from __future__ import annotations
import ast
import io
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'streamlit_app.py'

class DummyStreamlit(types.ModuleType):
    def __init__(self):
        super().__init__('streamlit')
        self.secrets = {}
        self.session_state = {}
    def set_page_config(self, **kwargs): pass

class Upload:
    def __init__(self, value): self.value=value
    def getvalue(self): return self.value

class ProjectChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Load app helpers without executing the Streamlit UI at module import time.
        tree=ast.parse(APP.read_text(encoding='utf-8'))
        tree.body=[node for node in tree.body if not (isinstance(node, ast.Expr) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name) and node.value.func.id=='render_app')]
        module=ast.fix_missing_locations(tree)
        dummy=DummyStreamlit();sys.modules['streamlit']=dummy
        namespace={'__file__':str(APP),'__name__':'nexora_test'}
        exec(compile(module,str(APP),'exec'),namespace)
        cls.ns=namespace
        cls.ns['LOCAL_DB']=Path(tempfile.gettempdir())/'nexora_street_ops_test.sqlite3'
        for suffix in ('','-wal','-shm'):
            try:Path(str(cls.ns['LOCAL_DB'])+suffix).unlink()
            except FileNotFoundError:pass
        cls.ns['init_local_db']()

    def test_username_normalization(self):
        fn=self.ns['normalize_username']
        self.assertEqual(fn('Abu Zer!!_21'),'abuzer_21')
        self.assertEqual(fn('A'*30),'a'*20)

    def test_local_password_hash_and_login(self):
        create=self.ns['create_local_account'];verify=self.ns['verify_local_account']
        create('pilot_01','securePass123!',None)
        self.assertTrue(verify('pilot_01','securePass123!'))
        self.assertFalse(verify('pilot_01','wrong-password'))
        self.assertFalse(verify('missing','securePass123!'))
        profile=self.ns['local_profile']('pilot_01')
        self.assertEqual(profile['username'],'pilot_01')

    def test_avatar_compression(self):
        image=Image.new('RGB',(1200,800),(30,140,180));buffer=io.BytesIO();image.save(buffer,format='PNG')
        packed=self.ns['prepare_avatar'](Upload(buffer.getvalue()))
        self.assertTrue(packed.startswith(b'RIFF'))
        with Image.open(io.BytesIO(packed)) as result:
            self.assertEqual(result.format,'WEBP')
            self.assertLessEqual(max(result.size),512)

    def test_game_html_bundle(self):
        assets=self.ns['image_assets_as_data_urls']()
        config={'username':'testpilot','userId':'test-id','carId':'spectre','weaponId':'rifle','room':'NEON-01','online':False,'assets':assets}
        html=self.ns['build_game_html'](config)
        self.assertNotIn('/*__GAME_CSS__*/',html)
        self.assertNotIn('/*__GAME_CONFIG__*/',html)
        self.assertNotIn('/*__GAME_JS__*/',html)
        self.assertIn('window.NEXORA_CONFIG =',html)
        self.assertIn('id=\"gameCanvas\"',html)
        self.assertEqual(len(assets),12)
        self.assertIn('data:image/png;base64,',html)

    def test_assets_and_deployment_files(self):
        required=['car_spectre','car_gt','car_muscle','car_rally','weapon_rifle','weapon_marksman','weapon_shotgun','weapon_lmg','weapon_pistol','item_ammo','item_armor','item_medkit']
        for name in required:
            path=ROOT/'assets'/f'{name}.png'
            self.assertTrue(path.exists(),name)
            with Image.open(path) as img:
                self.assertEqual(img.mode,'RGBA')
                self.assertGreater(img.width,30)
        for file in ['streamlit_app.py','requirements.txt','README_TR.md','game/game.html','game/game.css','game/game.js','supabase/setup.sql']:
            self.assertTrue((ROOT/file).is_file(),file)

if __name__=='__main__':
    unittest.main(verbosity=2)
