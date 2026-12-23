import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from app.indexer.itempanel_icon_catalog import ItemPanelIconCatalog, ItemPanelIconEntry
from app.services.resource_icon_semantics import read_icon_semantics, summarize_pixels, _bounded_png


class ResourceIconSemanticsTests(unittest.TestCase):
    def test_pixel_families_alpha_and_shape(self):
        rows=[bytes([255,0,0,255]*5+[0,0,255,255]*2+[255,255,255,0])]*2
        result=summarize_pixels(8,2,rows)
        self.assertEqual(result['silhouette'],'wide')
        self.assertEqual(result['palette'][0],{'color':'red','hex':'#ff0000','share':.714})
        self.assertEqual(result['palette'][1]['color'],'blue')
        self.assertNotIn('white',[p['color'] for p in result['palette']])

    def test_exact_sprite_no_meta_or_nbt_guess(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);catalog=ItemPanelIconCatalog(root/'none.csv',root)
            data=catalog._encode_rgba_png(4,4,bytes([230,130,40,255]*10+[225,125,35,255]*3+[240,140,45,255]*3));(root/'icon.png').write_bytes(data)
            self.assertTrue(_bounded_png(data))
            catalog.entries_by_key[('example:item',0)]=ItemPanelIconEntry('example:item',0,'Test','icon.png')
            context=SimpleNamespace(itempanel_icon_catalog=catalog)
            entry=SimpleNamespace(canonical_key='example:item',meta=0,has_nbt=False,nbt_raw=None)
            profile=read_icon_semantics(context,entry)
            self.assertEqual(profile['palette'][0]['color'],'orange')
            entry.meta=1;self.assertIsNone(read_icon_semantics(context,entry))
            entry.meta=0;entry.has_nbt=True;self.assertIsNone(read_icon_semantics(context,entry))
            self.assertFalse(_bounded_png(b'not png'))

if __name__=='__main__':unittest.main()
