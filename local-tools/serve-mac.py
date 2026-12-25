"""Loopback-only static server and opt-in, foreground accelerometer bridge."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse, json, os, platform, secrets, select, signal, subprocess, threading, time
from urllib.parse import urlsplit, parse_qs

ROOT=Path(__file__).resolve().parents[1]
BIN=ROOT/"out"/"mac-motion"
SRC=ROOT/"local-tools"/"mac-motion.c"

class Motion:
    def __init__(self, available):
        self.available=available
        self.lock=threading.Lock()
        self.token=None
        self.deadline=0
        self.process=None
    def _stop_locked(self):
        self.token=None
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
    def start(self):
        with self.lock:
            if not self.available:return (None,503)
            # A second tab must not terminate the foreground tab's hardware session.
            if self.process and self.process.poll() is None:return (None,409)
            if self.token and self.process is None and time.monotonic()<self.deadline:return (None,409)
            self._stop_locked()
            if self.process:return (None,409)
            self.token=secrets.token_urlsafe(24)
            self.deadline=time.monotonic()+8
            return (self.token,200)
    def open(self,token):
        with self.lock:
            if not token or token!=self.token or self.process or time.monotonic()>self.deadline:return None
            try:
                self.process=subprocess.Popen([str(BIN)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=0)
                return self.process
            except OSError:
                self._stop_locked();return None
    def stop(self,token=None):
        with self.lock:
            if token is None or token==self.token:self._stop_locked()

class Handler(SimpleHTTPRequestHandler):
    protocol_version="HTTP/1.0"
    def log_message(self,*args):
        # No request logs (tokens and motion are not recorded).
        pass
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        super().end_headers()
    def good_host(self):
        return self.headers.get("Host") in (f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}")
    def json(self,data,status=200):
        body=json.dumps(data,separators=(",",":")).encode()
        self.send_response(status);self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def do_POST(self):
        if not self.good_host() or self.headers.get("Origin")!="http://"+self.headers.get("Host","") or self.headers.get("X-Boobo-Motion")!="local-v2":
            self.json({"error":"same-origin local request required"},403);return
        if self.path=="/api/motion/start":
            token,status=self.server.motion.start()
            self.json({"token":token,"busy":status==409},status);return
        if self.path=="/api/motion/stop":
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=1024:self.json({"error":"invalid token"},400);return
            try:token=json.loads(self.rfile.read(n)).get("token")
            except (ValueError,AttributeError):self.json({"error":"invalid token"},400);return
            if not isinstance(token,str):self.json({"error":"invalid token"},400);return
            self.server.motion.stop(token);self.json({"stopped":True});return
        self.send_error(404)
    def do_GET(self):
        if not self.good_host():self.send_error(403);return
        url=urlsplit(self.path)
        if url.path=="/api/motion/status":
            self.json({"available":self.server.motion.available,"protocol":2});return
        if url.path=="/api/motion/live":
            token=parse_qs(url.query).get("token",[None])[0]
            p=self.server.motion.open(token)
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
                self.server.motion.stop(token)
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
    args=parser.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),partial(Handler,directory=str(ROOT/"site")))
    server.motion=Motion(build())
    def close(*_):
        server.motion.stop()
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM,close)
    print(f"Booboink: http://127.0.0.1:{args.port}/",flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        server.motion.stop()
        server.server_close()

if __name__=="__main__":main()
