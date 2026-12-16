#!/usr/bin/env python3
"""Anonymous, uncached initial HTML. Never forwards cookies or authorization.
Only home/archive/article documents are routed here; Rust remains authoritative.
"""
import html,json,os,re
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.request import urlopen,Request
from urllib.error import HTTPError
from pathlib import Path
from markdown_it import MarkdownIt
ORIGIN=os.environ.get('SEO_BACKEND','http://127.0.0.1:3006')
META=json.loads(Path(os.environ.get('SEO_META','site-meta.json')).read_text())
SITE='https://blog.chuyi.uk'
LOCKED='这篇文章已加密，输入访问密码后可阅读。'
def get(path):
    try:
        with urlopen(Request(ORIGIN+path,headers={'Accept':'application/json' if path.startswith('/api/') else 'text/html'}),timeout=6) as r:
            return r.status,r.read(12_000_000).decode('utf-8')
    except HTTPError as e:return e.code,e.read().decode('utf-8')
def api(path):
    status,body=get('/api'+path)
    if status!=200:raise ValueError('Public API unavailable')
    data=json.loads(body)
    if data.get('code')!=200:raise ValueError('Invalid API envelope')
    return data['data']
def esc(value):return html.escape(str(value),quote=True)
def public_posts():
    posts=[];page=1
    while True:
        data=api(f'/posts?status=Published&page={page}&page_size=100')
        batch=data['items'];posts.extend(x for x in batch if x.get('status')==1)
        if not batch or page*data.get('page_size',100)>=data['total']:break
        page+=1
        if page>100:raise ValueError('Archive exceeds pagination limit')
    return posts

def post_list(posts):
    return '<ul>'+''.join(f'<li><a href="/article/{int(p["id"])}">{esc(p["title"])}</a> <time datetime="{esc(p["created_at"])}">{esc(p["created_at"][:10])}</time>'+(' · 加密文章' if p.get('locked') else '')+'</li>' for p in posts)+'</ul>'
def article_body(post):
    if post.get('status')!=1:raise ValueError('Not published')
    body=f'<article><h1>{esc(post["title"])}</h1><p><time datetime="{esc(post["created_at"])}">{esc(post["created_at"][:10])}</time> · {esc(post.get("category_name") or "文章")}</p>'
    if post.get('locked'):return body+f'<p>{LOCKED}</p></article>'
    # Match the frontend: raw HTML disabled, unsafe URL schemes rejected, and a
    # single newline inside a paragraph is a line break (remark-breaks).
    md=MarkdownIt('commonmark',{'html':False,'breaks':True}).enable('table').enable('strikethrough')
    return body+md.render(post.get('content') or '')+'</article>'
def enrich(shell,path):
    nav='<nav aria-label="站点导航"><a href="/">首页</a> · <a href="/articles">文章归档</a> · <a href="/projects">在线工具与项目</a> · <a href="/about">关于</a></nav>'
    if path in ['/','/articles']:
        posts=public_posts()
        if path=='/':
            about=api('/about');body=f'<h1>{esc(about.get("title") or "chuyi")}</h1><p>{esc(about.get("content") or "")}</p><h2>最近文章</h2>'+post_list(posts[:10])+'<p><a href="/articles">浏览全部文章</a></p><p><a href="/projects">项目</a></p>'
        else:body='<h1>文章归档</h1><p>按时间浏览技术文章与个人笔记。</p>'+post_list(posts)
        title=esc(META[path]['title']+("" if path=='/' else " · chuyi's blog"));desc=esc(META[path]['description'])
        shell=re.sub(r'<title[^>]*>.*?</title>',lambda m:f'<title data-rh="true">{title}</title>',shell,flags=re.S)
        for key,value in [('description',desc),('og:title',title),('og:description',desc),('twitter:title',title),('twitter:description',desc)]:
            shell=re.sub(r'(<meta\b[^>]*(?:name|property)="'+re.escape(key)+r'"[^>]*content=")[^"]*(")',lambda m:m[1]+value+m[2],shell)
    else:
        post=api('/posts/'+path.split('/')[-1]);body=article_body(post)
        # Neighbor links come only from the public API, matching frontend navigation.
        try:
            adj=api('/posts/'+str(post['id'])+'/adjacent')
            links=[f'<a href="/article/{int(v["id"])}">{esc(v["title"])}</a>' for v in adj.values() if isinstance(v,dict) and v.get('id')]
            body+='<nav aria-label="相邻文章">'+' · '.join(links)+'</nav>'
        except Exception:pass
    content=nav+body
    return shell.replace('<div id="root"></div>','<div id="root"><main style="max-width:56rem;margin:3rem auto;padding:0 1.5rem;line-height:1.8;overflow-wrap:anywhere">'+content+'</main></div>',1)
class Handler(BaseHTTPRequestHandler):
    def do_HEAD(self):self.do_GET()
    def do_GET(self):
        path=self.path.split('?',1)[0]
        if path not in ['/','/articles'] and not re.fullmatch(r'/article/[1-9][0-9]*',path):
            self.send_error(404);return
        try:
            status,shell=get(path)
            if status==200:
                try:shell=enrich(shell,path)
                except Exception:pass # Availability: return Rust's original shell on API/render failure.
            data=shell.encode();self.send_response(status);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)));self.end_headers()
            if self.command!='HEAD':self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError):pass
        except Exception:self.send_error(502)
    def log_message(self,*args):pass # Do not log query strings or credentials.
if __name__=='__main__':ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('SEO_PORT','3007'))),Handler).serve_forever()
