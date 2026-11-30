"""QA mutation test: a missing nav or footer href must fail the static link test.
Run from the repo root: python3 tests/link-mutation.qa.py"""
import importlib.util,unittest,pathlib,json
s=importlib.util.spec_from_file_location('pages',str(pathlib.Path(__file__).with_name('check_pages.py')));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
original=m.load
results=[]
for target in ['nav','footer']:
 def altered(path):
  p=original(path)
  if pathlib.Path(path).name=='index.html':
   marker='<nav' if target=='nav' else '<footer'
   pos=p.src.index(marker);start=p.src.index('href="',pos)+6;end=p.src.index('"',start)
   p=m.Page();p.feed(original(path).src[:start]+'missing-qa.html'+original(path).src[end:])
  return p
 m.load=altered
 suite=unittest.TestSuite([m.PageTests('test_nav_and_footer_links_point_to_existing_pages')]);r=unittest.TextTestRunner().run(suite);results.append({'target':target,'failed':not r.wasSuccessful()})
print(json.dumps(results))
assert all(r['failed'] for r in results), 'Missing nav/footer href must fail the static link test'
