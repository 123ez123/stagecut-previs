"""工作台全局的导演模型连接；凭据只在本机服务内读取。"""
import base64
from contextlib import contextmanager
from contextvars import ContextVar
import ipaddress
import json
import math
import mimetypes
import os
from pathlib import Path
import shutil
import ssl
import sys
import tempfile
import threading
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, HTTPSHandler


_LOCK = threading.RLock()
_SESSION = ContextVar('stagecut_ai_session', default=None)


def settings_path():
    return Path(os.environ.get('STAGECUT_SETTINGS_DIR') or Path.home()/'.config'/'stagecut')/'ai-connection.json'


def cli_path():
    paths = [shutil.which('codex'), '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex']
    return next((str(p) for p in paths if p and Path(p).is_file() and os.access(p, os.X_OK)), None)


def read():
    path = settings_path()
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(data, dict) or data.get('provider') not in ('codex', 'compatible'):
            raise ValueError()
        return data
    except FileNotFoundError:
        return {'provider':'codex', 'baseUrl':'', 'model':'', 'apiKey':''}
    except (OSError, ValueError):
        raise ValueError('无法读取本机 AI 连接配置，请检查设置文件。') from None


def active():
    return _SESSION.get() or read()


@contextmanager
def session():
    """一轮排镜使用同一份连接快照，修改设置只影响下一个任务。"""
    mark = _SESSION.set(active())
    try:
        yield
    finally:
        _SESSION.reset(mark)


def public(data):
    return {k:data[k] for k in ('provider','baseUrl','model')} | {
        'hasKey':bool(data.get('apiKey')), 'codexAvailable':bool(cli_path())}


def is_local(host):
    if host == 'localhost':
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def address(raw):
    if not isinstance(raw,str) or any(ord(c)<33 for c in raw.strip()) or '\\' in raw:
        raise ValueError('请输入有效的 API 基础地址。')
    try:
        parts = urlsplit(raw.strip().rstrip('/'))
        host = parts.hostname
        _ = parts.port
        valid = host and not (parts.username or parts.password or parts.query or parts.fragment)
    except ValueError:
        valid = False
    if not valid or parts.scheme not in ('http','https'):
        raise ValueError('API 地址应包含协议和主机，密钥请填在单独的输入框。')
    if parts.scheme == 'http' and not is_local(host):
        raise ValueError('远程 API 请使用 HTTPS。本机模型可使用 http://localhost 地址。')
    return parts.geturl().removesuffix('/chat/completions').rstrip('/')


def draft(changes, *, saving=False):
    old = read()
    data = dict(old)
    provider = changes.get('provider',old['provider'])
    if provider not in ('codex','compatible'):
        raise ValueError('请选择本地 Codex 或兼容 API。')
    data['provider'] = provider
    if changes.get('clearKey'):
        data['apiKey'] = ''
    if provider == 'codex':
        return data
    base = address(changes.get('baseUrl',old['baseUrl']))
    model = changes.get('model',old['model'])
    if not isinstance(model,str) or not model.strip() or len(model)>300 or any(ord(c)<32 for c in model):
        raise ValueError('请输入供应商提供的模型 ID。')
    key = changes.get('apiKey','')
    if not isinstance(key,str) or len(key)>8192 or (key.strip() and not all(33<=ord(c)<=126 for c in key.strip())):
        raise ValueError('API Key 格式无效，请重新粘贴。')
    # 更换服务器或代理路径时，绝不把原平台保存的密钥转发给新地址。
    saved = data.get('apiKey','') if base == old['baseUrl'] else ''
    data.update(baseUrl=base, model=model.strip(), apiKey=key.strip() or saved)
    if not data['apiKey'] and not is_local(urlsplit(base).hostname) and not (saving and changes.get('clearKey')):
        raise ValueError('请填写这个 API 地址自己的密钥。')
    return data


def save(changes):
    with _LOCK:
        data = draft(changes,saving=True)
        path = settings_path()
        path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        # mkstemp 从创建起权限就是 0600；写完原子替换，避免崩溃留下半份密钥文件。
        fd,tmp = tempfile.mkstemp(prefix='.ai-',dir=path.parent)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as file:
                json.dump(data,file,ensure_ascii=False)
                file.flush()
                os.fsync(file.fileno())
            os.replace(tmp,path)
        finally:
            Path(tmp).unlink(missing_ok=True)
        return public(data)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None


def tls_context():
    context = ssl.create_default_context()
    if sys.platform == 'darwin' and not (os.getenv('SSL_CERT_FILE') or os.getenv('SSL_CERT_DIR')):
        # 部分 python.org 的 macOS 安装没有执行证书安装脚本，OpenSSL 会悄悄创建空信任库。
        # 显式指定的企业 CA 和已配置的证书目录优先；本机系统或 Homebrew 的证书仅补空库。
        paths = ssl.get_default_verify_paths()
        if not paths.cafile and not paths.capath and not context.cert_store_stats()['x509_ca']:
            for name in ('/etc/ssl/cert.pem','/opt/homebrew/etc/ca-certificates/cert.pem','/usr/local/etc/ca-certificates/cert.pem'):
                try:
                    context.load_verify_locations(cafile=name)
                    break
                except (OSError,ssl.SSLError):
                    continue
    return context


def chat(data,prompt,schema,images,timeout):
    if not data.get('apiKey') and not is_local(urlsplit(data['baseUrl']).hostname):
        raise ValueError('请在设置中填写当前 API 地址的密钥。')
    content = prompt
    if images:
        content = [{'type':'text','text':prompt}]
        for file in images:
            mime = mimetypes.guess_type(file)[0] or 'image/jpeg'
            encoded = base64.b64encode(Path(file).read_bytes()).decode('ascii')
            content.append({'type':'image_url','image_url':{'url':f'data:{mime};base64,{encoded}'}})
    # 兼容服务共同支持的 JSON 对象模式；复杂导演卡的结构与业务规则在本机再验。
    body = {'model':data['model'], 'messages':[
        {'role':'system','content':'只返回符合此 JSON Schema 的 JSON 对象。\n'+json.dumps(schema,ensure_ascii=False,separators=(',',':'))},
        {'role':'user','content':content}], 'response_format':{'type':'json_object'}, 'stream':False}
    headers = {'Content-Type':'application/json','Accept':'application/json'}
    if data.get('apiKey'):
        headers['Authorization'] = 'Bearer '+data['apiKey']
    request = Request(data['baseUrl']+'/chat/completions',data=json.dumps(body,ensure_ascii=False).encode(),headers=headers)
    try:
        with build_opener(NoRedirect,HTTPSHandler(context=tls_context())).open(request,timeout=timeout) as stream:
            limit = 12*1024*1024
            raw = stream.read(limit+1)
    except HTTPError as error:
        messages = {401:'密钥无效或与站点不匹配',403:'当前密钥没有调用权限',404:'请核对基础地址和模型 ID',
                    413:'输入材料超过服务限制',429:'请检查额度或稍后再试',402:'请检查账户额度'}
        detail = messages.get(error.code)
        if not detail and images and error.code in (400,415,422):
            detail = '模型或端点拒绝带图的请求，审片请选支持图片和 JSON 输出的模型'
        if not detail:
            detail = '请核对模型、Chat Completions 和 JSON 输出支持' if error.code<500 else '服务暂时不可用'
        # 平台原始错误可能回显密钥或剧本，界面只显示状态码和本机说明。
        error.close()
        raise RuntimeError(f'AI API 返回 HTTP {error.code}，{detail}。') from None
    except (URLError,OSError):
        raise RuntimeError('未能连接 AI API，请检查地址、网络、证书或服务响应时间。') from None
    if len(raw)>limit:
        raise RuntimeError('AI API 回复超过本机单次读取上限，请缩小拆镜批次。')
    try:
        choice = json.loads(raw)['choices'][0]
        answer = choice['message']['content']
    except (ValueError,KeyError,IndexError,TypeError):
        raise RuntimeError('AI API 没有返回 Chat Completions 格式的结果。') from None
    if choice.get('finish_reason')=='length':
        raise RuntimeError('模型输出被截断，请选择可输出更长内容的模型，或缩短剧本。')
    if not isinstance(answer,str):
        raise RuntimeError('AI API 没有返回可读取的 JSON 文本。')
    return answer


def validate(value,schema,where='结果'):
    """检查本项目使用的 JSON Schema 子集；兼容端点的 JSON 模式只保证能解析。"""
    if 'anyOf' in schema:
        for alternative in schema['anyOf']:
            try:
                validate(value,alternative,where)
                return
            except ValueError:
                continue
        raise ValueError(where+' 不符合允许的字段类型')
    typ = schema['type']
    types = {'object':(dict,), 'array':(list,), 'string':(str,), 'boolean':(bool,),
             'number':(int,float), 'integer':(int,), 'null':(type(None),)}
    if type(value) not in types[typ] or isinstance(value,float) and not math.isfinite(value):
        raise ValueError(where+' 类型不正确')
    if 'enum' in schema and value not in schema['enum']:
        raise ValueError(where+' 不在允许的选项中')
    if typ=='object':
        fields = schema['properties']
        if set(schema['required'])-value.keys() or schema.get('additionalProperties') is False and value.keys()-fields.keys():
            raise ValueError(where+' 的字段与规定结构不符')
        for k,sub in fields.items():
            if k in value:
                validate(value[k],sub,where+'.'+k)
    elif typ=='array':
        for i,item in enumerate(value):
            validate(item,schema['items'],f'{where}[{i}]')
