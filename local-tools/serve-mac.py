"""Loopback-only static server and opt-in, foreground accelerometer bridge."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse, json, os, platform, secrets, select, signal, subprocess, threading, time
from urllib.parse import urlsplit, parse_qs

ROOT=Path(__file__).resolve().parents[1]
BIN=ROOT/"out"/"mac-motion"
SRC=ROOT/"local-tools"/"mac-motion.c"
LIVE_ORIGIN="https://booboink-gourab.pages.dev"
MOTION_ROUTES={"/api/motion/status","/api/motion/start","/api/motion/live","/api/motion/stop"}

class Motion:
    def __init__(self, available):
        self.available=available
        self.lock=threading.Lock()
        self.token=None
        self.owner=None
        self.deadline=0
        self.process=None
    def _stop_locked(self):
        self.token=None
        self.owner=None
        self.deadline=0
        p,self.process=self.process,None
        if p and p.poll() is None:
            try:
                p.terminate()
                p.wait(timeout=2)
            except ProcessLookupError:
                pass
            except subprocess.TimeoutExpired:
                # Preserve normal cleanup; do not forcibly kill a sensor session.
                self.process=p
    def start(self,owner):
        with self.lock:
            if not self.available:return (None,503)
            # A second tab must not terminate the foreground tab's hardware session.
            if self.process and self.process.poll() is None:return (None,409)
            if self.token and self.process is None and time.monotonic()<self.deadline:return (None,409)
            self._stop_locked()
            if self.process:return (None,409)
            self.token=secrets.token_urlsafe(24)
            self.owner=owner
            self.deadline=time.monotonic()+8
            return (self.token,200)
    def open(self,token,owner):
        with self.lock:
            if not token or token!=self.token or owner!=self.owner or self.process or time.monotonic()>self.deadline:return None
            try:
                self.process=subprocess.Popen([str(BIN)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=0)
                return self.process
            except OSError:
                self._stop_locked();return None
    def stop(self,token=None,owner=None):
        with self.lock:
            if token is None or (token==self.token and owner==self.owner):self._stop_locked()

class Handler(SimpleHTTPRequestHandler):
    protocol_version="HTTP/1.0"
    def log_message(self,*args):
        # No request logs (tokens and motion are not recorded).
        pass
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        if self.remote_allowed():
            self.send_header("Access-Control-Allow-Origin",LIVE_ORIGIN)
            self.send_header("Vary","Origin")
        super().end_headers()
    def good_host(self):
        return self.headers.get("Host") in (f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}")
    def remote_allowed(self):
        return (getattr(self.server,"allow_live",False) and self.good_host()
                and self.headers.get("Origin")==LIVE_ORIGIN
                and urlsplit(self.path).path in MOTION_ROUTES)
    def owner(self, allow_missing=False):
        origin=self.headers.get("Origin")
        own="http://"+self.headers.get("Host","")
        if not self.good_host():return None
        if self.remote_allowed():return LIVE_ORIGIN
        if origin==own or (allow_missing and not origin and self.headers.get("Sec-Fetch-Site") not in ("cross-site","same-site")):return own
        return None
    def do_OPTIONS(self):
        if not self.remote_allowed():
            self.send_error(403);return
        route=urlsplit(self.path).path
        method=self.headers.get("Access-Control-Request-Method")
        allowed="POST" if route in ("/api/motion/start","/api/motion/stop") else "GET"
        requested={h.strip().lower() for h in self.headers.get("Access-Control-Request-Headers","").split(",") if h.strip()}
        if method!=allowed or not requested.issubset({"content-type","x-boobo-motion"}):
            self.send_error(403);return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods",allowed)
        self.send_header("Access-Control-Allow-Headers","Content-Type, X-Boobo-Motion")
        if self.headers.get("Access-Control-Request-Private-Network")=="true":
            self.send_header("Access-Control-Allow-Private-Network","true")
        self.send_header("Content-Length","0")
        self.end_headers()
    def json(self,data,status=200):
        body=json.dumps(data,separators=(",",":")).encode()
        self.send_response(status);self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def do_POST(self):
        owner=self.owner()
        if not owner or self.headers.get("X-Boobo-Motion")!="local-v2":
            self.json({"error":"authorized local request required"},403);return
        if self.path=="/api/motion/start":
            token,status=self.server.motion.start(owner)
            self.json({"token":token,"busy":status==409},status);return
        if self.path=="/api/motion/stop":
            try:n=int(self.headers.get("Content-Length","0"))
            except ValueError:self.json({"error":"invalid length"},400);return
            if not 0<n<=1024:self.json({"error":"invalid token"},400);return
            try:token=json.loads(self.rfile.read(n)).get("token")
            except (ValueError,AttributeError):self.json({"error":"invalid token"},400);return
            if not isinstance(token,str):self.json({"error":"invalid token"},400);return
            self.server.motion.stop(token,owner);self.json({"stopped":True});return
        self.send_error(404)
    def do_GET(self):
        if not self.good_host():self.send_error(403);return
        url=urlsplit(self.path)
        if url.path=="/motion-companion.html":
            if not self.server.allow_live:self.send_error(404);return
            body=(ROOT/"local-tools"/"motion-companion.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type","text/html; charset=utf-8")
            self.send_header("Content-Length",str(len(body)))
            self.send_header("X-Frame-Options","DENY")
            self.end_headers()
            self.wfile.write(body)
            return
        if url.path=="/api/motion/status":
            if not self.owner(allow_missing=True):self.send_error(403);return
            self.json({"available":self.server.motion.available,"protocol":2,"live_enabled":self.server.allow_live});return
        if url.path=="/api/motion/live":
            owner=self.owner(allow_missing=True)
            if not owner:self.send_error(403);return
            token=parse_qs(url.query).get("token",[None])[0]
            p=self.server.motion.open(token,owner)
            if p is None:self.send_error(403);return
            try:
                self.send_response(200);self.send_header("Content-Type","text/event-stream")
                self.send_header("Connection","close");self.end_headers()
                self.connection.settimeout(3)
                self.wfile.write(b": connected\n\n");self.wfile.flush()
                pending=b""
                while p.poll() is None:
                    ready,_,_=select.select([p.stdout],[],[],1)
                    if not ready:
                        self.wfile.write(b": pulse\n\n");self.wfile.flush();continue
                    chunk=os.read(p.stdout.fileno(),4096)
                    if not chunk:break
                    pending+=chunk
                    if len(pending)>8192:break
                    while b"\n" in pending:
                        row,pending=pending.split(b"\n",1)
                        try:
                            sample=json.loads(row)
                            if not all(isinstance(sample[k],(float,int)) and abs(sample[k])<=120 for k in "xyz"):continue
                        except (ValueError,KeyError,TypeError):continue
                        self.wfile.write(b"data: "+row+b"\n\n")
                    self.wfile.flush()
            except (BrokenPipeError,ConnectionResetError,TimeoutError,OSError):
                pass
            finally:
                self.server.motion.stop(token,owner)
                if p.poll() is None:p.terminate()
                try:p.wait(timeout=3)
                except subprocess.TimeoutExpired:p.terminate()
                if p.stdout:p.stdout.close()
            return
        super().do_GET()
    def do_HEAD(self):
        if not self.good_host():self.send_error(403);return
        super().do_HEAD()

def build():
    if platform.system()!="Darwin" or platform.machine()!="arm64":return False
    if not BIN.exists() or BIN.stat().st_mtime<SRC.stat().st_mtime:
        BIN.parent.mkdir(exist_ok=True)
        result=subprocess.run(["clang","-O2",str(SRC),"-framework","IOKit","-framework","CoreFoundation","-o",str(BIN)],capture_output=True)
        if result.returncode:
            print("Native motion could not compile; normal browser and pointer input still work.",flush=True)
            return False
    return True

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=7333)
    parser.add_argument("--allow-live",action="store_true",help="Enable opt-in requests from the exact published Booboink origin")
    args=parser.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),partial(Handler,directory=str(ROOT/"site")))
    server.motion=Motion(build())
    server.allow_live=args.allow_live
    def close(*_):
        server.motion.stop()
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM,close)
    print(f"Booboink: http://127.0.0.1:{args.port}/",flush=True)
    if args.allow_live:print(f"Allowed live site: {LIVE_ORIGIN} (local-only; stops when this helper closes)",flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        server.motion.stop()
        server.server_close()

if __name__=="__main__":main()
