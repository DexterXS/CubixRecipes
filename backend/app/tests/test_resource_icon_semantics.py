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
        self.assertEqual(result['palette'][0],{'color':'red','shade':'red','hex':'#ff0000','share':.714})
        self.assertEqual(result['palette'][1]['color'],'blue')
        self.assertNotIn('white',[p['color'] for p in result['palette']])

    def test_light_dark_shades_and_weighted_shares(self):
        row=bytes([130,180,255,255]*4+[10,35,90,255]*3+
                  [110,210,220,128]*2+[255,0,0,0])
        result=summarize_pixels(10,1,[row])
        bins={item['shade']:item for item in result['palette']}
        self.assertEqual(bins['light_blue']['color'],'blue')
        self.assertEqual(bins['dark_blue']['color'],'blue')
        self.assertAlmostEqual(bins['light_blue']['share'],.500,places=2)
        self.assertAlmostEqual(bins['dark_blue']['share'],.375,places=2)
        self.assertAlmostEqual(bins['light_cyan']['share'],.125,places=2)
        self.assertEqual(bins['dark_blue']['hex'],'#0a235a')
        self.assertNotIn('red',bins)
        self.assertEqual(result['other_share'],0)
        # More than six meaningful bins preserve the visible share as
        # residual rather than normalizing the selected colors to 100%.
        colors=[[255,0,0,255],[10,35,90,255],[130,180,255,255],
                [30,200,40,255],[255,180,10,255],[180,40,230,255],
                [110,210,220,255],[255,255,255,255]]
        diverse=summarize_pixels(8,1,[bytes(sum(colors,[]))])
        self.assertEqual(len(diverse['palette']),6)
        self.assertEqual(diverse['other_share'],.25)
        self.assertAlmostEqual(sum(c['share'] for c in diverse['palette'])+diverse['other_share'],1)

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
