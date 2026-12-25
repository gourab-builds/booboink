"""Verify origin allowlist, optional live mode, and origin-bound tokens without hardware."""
import http.client
import importlib.util
import json
from pathlib import Path
from threading import Thread
from functools import partial
import unittest

spec=importlib.util.spec_from_file_location("bridge",Path(__file__).with_name("serve-mac.py"))
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.server=mod.ThreadingHTTPServer(("127.0.0.1",0),partial(mod.Handler,directory=str(mod.ROOT/"site")))
        self.server.motion=mod.Motion(True)
        self.server.allow_live=False
        self.port=self.server.server_port
        self.local=f"http://127.0.0.1:{self.port}"
        self.thread=Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
    def tearDown(self):
        self.server.motion.stop()
        self.server.shutdown();self.server.server_close();self.thread.join()
    def req(self,method,path,origin=None,extra=None,body=None):
        headers=extra.copy() if extra else {}
        if origin:headers["Origin"]=origin
        connection=http.client.HTTPConnection("127.0.0.1",self.port,timeout=3)
        connection.request(method,path,body=body,headers=headers)
        response=connection.getresponse()
        result=response.status,dict(response.getheaders()),response.read()
        connection.close()
        return result
    def post(self,path,origin,obj):
        return self.req("POST","/api/motion/"+path,origin,{"X-Boobo-Motion":"local-v2","Content-Type":"application/json"},json.dumps(obj))
    def test_default_isolated(self):
        self.assertEqual(self.post("start",mod.LIVE_ORIGIN,{})[0],403)
        self.assertEqual(self.req("GET","/api/motion/status",mod.LIVE_ORIGIN)[0],403)
        self.assertEqual(self.req("GET","/motion-companion.html")[0],404)
        self.assertEqual(self.post("start",self.local,{})[0],200)
    def test_opt_in_and_origin_binding(self):
        self.server.allow_live=True
        status,h,body=self.req("GET","/motion-companion.html")
        self.assertEqual(status,200);self.assertEqual(h["X-Frame-Options"],"DENY");self.assertIn(b"Mac motion companion",body)
        status,h,_=self.req("OPTIONS","/api/motion/start",mod.LIVE_ORIGIN,{"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type,x-boobo-motion","Access-Control-Request-Private-Network":"true"})
        self.assertEqual(status,204);self.assertEqual(h["Access-Control-Allow-Origin"],mod.LIVE_ORIGIN)
        self.assertEqual(h["Access-Control-Allow-Private-Network"],"true")
        self.assertEqual(self.req("OPTIONS","/api/motion/start","https://evil.example",{"Access-Control-Request-Method":"POST"})[0],403)
        self.assertEqual(self.req("OPTIONS","/api/motion/start",mod.LIVE_ORIGIN,{"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"authorization"})[0],403)
        self.assertEqual(self.req("GET","/api/motion/status",mod.LIVE_ORIGIN)[0],200)
        self.assertEqual(self.req("GET","/api/motion/status","https://evil.example")[0],403)
        self.assertEqual(self.req("POST","/api/motion/start",mod.LIVE_ORIGIN,body="{}")[0],403)
        status,h,body=self.post("start",mod.LIVE_ORIGIN,{})
        self.assertEqual(status,200);self.assertEqual(h["Access-Control-Allow-Origin"],mod.LIVE_ORIGIN)
        token=json.loads(body)["token"]
        self.assertEqual(self.req("GET","/api/motion/live?token="+token,self.local)[0],403)
        self.assertEqual(self.post("start",mod.LIVE_ORIGIN,{})[0],409)
        self.post("stop",self.local,{"token":token}); self.assertEqual(self.server.motion.token,token)
        self.post("stop",mod.LIVE_ORIGIN,{"token":token}); self.assertIsNone(self.server.motion.token)
        self.assertNotIn("Access-Control-Allow-Origin",self.req("GET","/index.html",mod.LIVE_ORIGIN)[1])

if __name__=="__main__":unittest.main()
