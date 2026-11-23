"""独立临时配置和本机 HTTP 假供应商，覆盖一次完整的设置、看图和改稿。"""
import base64
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import ssl
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import ai_connection as ai
import planner


@contextmanager
def provider(responses):
    seen=[]
    class Fake(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def do_POST(self):
            seen.append((self.path,self.headers.get('Authorization'),json.loads(self.rfile.read(int(self.headers['Content-Length'])))))
            item=responses.pop(0)
            if isinstance(item,tuple):
                code,result,headers=item
            else:
                code,result,headers=200,{'choices':[{'message':{'content':item},'finish_reason':'stop'}]},{}
            self.send_response(code)
            for k,v in headers.items():self.send_header(k,v)
            self.end_headers()
            self.wfile.write(json.dumps(result).encode())
    with ThreadingHTTPServer(('127.0.0.1',0),Fake) as service:
        thread=threading.Thread(target=service.serve_forever,daemon=True)
        thread.start()
        try:yield f'http://127.0.0.1:{service.server_port}/v1',seen
        finally:service.shutdown();thread.join(5)


class AIConnectionTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        env=patch.dict(os.environ,{'STAGECUT_SETTINGS_DIR':tmp.name});env.start();self.addCleanup(env.stop)
        self.dummy='just-for-local-tests'

    def test_private_config_and_endpoint_changes(self):
        self.assertEqual(ai.public(ai.read())['provider'],'codex')
        settings={'provider':'compatible','baseUrl':'https://example.org/v1','model':'demo','apiKey':self.dummy}
        state=ai.save(settings)
        self.assertTrue(state['hasKey'])
        self.assertNotIn(self.dummy,json.dumps(state))
        self.assertEqual(ai.settings_path().stat().st_mode & 0o777,0o600)
        self.assertEqual(ai.draft({'provider':'compatible','apiKey':'','model':'new'})['apiKey'],self.dummy)
        self.assertEqual(ai.draft({'provider':'compatible','baseUrl':'https://example.org/v1/chat/completions'})['apiKey'],self.dummy)
        for url in ('https://else.example/v1','https://example.org/other','http://example.org/v1','https://a:b@example.org/v1',
                    'https://example.org/v1?key=private'):
            with self.subTest(url=url),self.assertRaises(ValueError):ai.draft({'provider':'compatible','baseUrl':url})
        self.assertFalse(ai.draft({'provider':'compatible','baseUrl':'http://localhost:9000/v1'})['apiKey'])
        ai.save({'provider':'codex'})
        self.assertTrue(ai.public(ai.read())['hasKey'])
        ai.save({'provider':'codex','clearKey':True})
        self.assertFalse(ai.public(ai.read())['hasKey'])

    def test_test_connection_uses_draft_without_persisting(self):
        with provider(['{"status":"ok"}']) as (url,seen):
            ans=planner.test_connection(dict(provider='compatible',baseUrl=url,model='demo',apiKey=self.dummy))
            self.assertTrue(ans['ok'])
            self.assertEqual(seen[0][0],'/v1/chat/completions')
            self.assertEqual(seen[0][1],'Bearer '+self.dummy)
            self.assertEqual(seen[0][2]['response_format'],{'type':'json_object'})
            self.assertFalse(ai.settings_path().exists())

    def test_sends_real_image_and_retries_invalid_structure(self):
        with provider(['{"answer":-10}','{"answer":"通过"}']) as (url,seen):
            ai.save(dict(provider='compatible',baseUrl=url,model='my-vision',apiKey=self.dummy))
            picture=ai.settings_path().parent/'frame.jpg';picture.write_bytes(b'\xff\xd8\xff\xd9')
            ans=planner.ask_codex('核对本镜',planner.obj({'answer':planner.enum(['通过'])}),lambda x:x,[picture])
            self.assertEqual(ans['answer'],'通过')
            self.assertEqual(len(seen),2)
            for _,_,payload in seen:
                content=payload['messages'][-1]['content']
                self.assertEqual(payload['model'],'my-vision')
                self.assertEqual(base64.b64decode(content[1]['image_url']['url'].split(',')[1]),picture.read_bytes())
                self.assertNotIn(self.dummy,str(payload))
            self.assertIn('上一稿',seen[1][2]['messages'][-1]['content'][0]['text'])

    def test_redirect_does_not_disclose_key_and_error_body_stays_private(self):
        with provider([]) as (sink,other),provider([(307,{'error':self.dummy},{'Location':sink}),(401,{'error':self.dummy},{})]) as (url,seen):
            draft=dict(provider='compatible',baseUrl=url,model='demo',apiKey=self.dummy)
            for code in (307,401):
                with self.assertRaisesRegex(RuntimeError,str(code)) as err:planner.test_connection(draft)
                self.assertNotIn(self.dummy,str(err.exception))
            self.assertEqual(other,[])
            self.assertEqual(len(seen),2)

    def test_mac_tls_uses_system_roots_only_for_empty_store(self):
        empty=Mock()
        empty.cert_store_stats.return_value={'x509_ca':0}
        with patch.dict(os.environ,{'SSL_CERT_FILE':'','SSL_CERT_DIR':''}),patch.object(ai.sys,'platform','darwin'), \
             patch.object(ai.ssl,'create_default_context',return_value=empty), \
             patch.object(ai.ssl,'get_default_verify_paths',return_value=Mock(cafile=None,capath=None)):
            self.assertIs(ai.tls_context(),empty)
            empty.load_verify_locations.assert_called_once_with(cafile='/etc/ssl/cert.pem')
            empty.reset_mock()
            with patch.dict(os.environ,{'SSL_CERT_FILE':'/company/certificate.pem'}):
                ai.tls_context()
            empty.load_verify_locations.assert_not_called()
            empty.cert_store_stats.return_value={'x509_ca':10}
            ai.tls_context()
            empty.load_verify_locations.assert_not_called()
        real=ai.tls_context()
        self.assertTrue(real.check_hostname)
        self.assertEqual(real.verify_mode,ssl.CERT_REQUIRED)

    def test_snapshot_holds_provider_during_job(self):
        with ai.session():
            ai.save(dict(provider='compatible',baseUrl='http://localhost:18888/v1',model='local'))
            self.assertEqual(ai.active()['provider'],'codex')
        self.assertEqual(ai.active()['provider'],'compatible')


if __name__=='__main__':
    unittest.main()
