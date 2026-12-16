import unittest
from unittest.mock import patch
import public_seo as seo
class SEOTests(unittest.TestCase):
    def post(self,**kw):return dict(id=1,title='<unsafe>',content='## Visible\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1))',status=1,locked=False,created_at='2026-11-29',**kw)
    def test_locked_body_never_leaks(self):
        p=self.post();p['locked']=True;p['content']='SECRET_SENTINEL';html=seo.article_body(p)
        self.assertNotIn('SECRET_SENTINEL',html);self.assertIn(seo.LOCKED,html)
    def test_markdown_safe_and_meaningful(self):
        html=seo.article_body(self.post());self.assertIn('<h2>Visible</h2>',html);self.assertNotIn('<script>',html);self.assertNotIn('href="javascript:',html);self.assertIn('&lt;unsafe&gt;',html)
    def test_single_newline_is_a_line_break(self):
        p=self.post();p['content']='第一行\n第二行';html=seo.article_body(p);self.assertIn('第一行<br />\n第二行',html)
    def test_draft_rejected(self):
        p=self.post();p['status']=0
        with self.assertRaises(ValueError):seo.article_body(p)
    def test_archive_only_published(self):
        with patch.object(seo,'api',return_value={'items':[self.post(),dict(self.post(),status=0)],'total':2,'page_size':100}):self.assertEqual(len(seo.public_posts()),1)
    def test_home_metadata_body(self):
        with patch.object(seo,'public_posts',return_value=[self.post()]),patch.object(seo,'api',return_value={'title':'Jamie','content':'hello'}):
            html=seo.enrich('<title>old</title><meta name="description" content="old"><div id="root"></div>','/')
            self.assertIn('/article/1',html);self.assertIn(seo.META['/']['title'],html);self.assertIn('/projects',html)
if __name__=='__main__':unittest.main()
