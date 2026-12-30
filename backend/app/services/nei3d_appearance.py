"""Bounded orthographic sampling of the actual textured NEI model.

Six model-local directions, not inferred placement orientation. No lighting or
invented pixels. Alpha holes reveal the next visible surface; translucent
pixels report their nearest sampled surface (not a glass compositing model).
"""
from __future__ import annotations

import io
import math
from collections import OrderedDict
from itertools import islice
from PIL import Image
from app.services.nei3d_geometry import FLAT,MAX_TRIANGLES,model_triangles
from app.services.resource_icon_semantics import summarize_pixels

RES=16
AXES={'front':(0,1,2,1),'back':(0,1,2,-1),'left':(2,1,0,-1),'right':(2,1,0,1),'top':(0,2,1,1),'bottom':(0,2,1,-1)}


class Textures:
    def __init__(self,read):self.read=read;self.cache=OrderedDict()
    def get(self,path):
        if not isinstance(path,str) or not path.startswith('textures/'):raise ValueError('Unverified texture')
        if path not in self.cache:
            with Image.open(io.BytesIO(self.read(path))) as im:
                if im.width*im.height>4_194_304:raise ValueError('Texture too large')
                im=im.convert('RGBA');im.thumbnail((256,256),Image.Resampling.NEAREST)
                self.cache[path]=(im.width,im.height,im.tobytes())
            if len(self.cache)>128:self.cache.popitem(last=False)
        self.cache.move_to_end(path);return self.cache[path]


def sample(texture,u,v,tint):
    w,h,data=texture;x=max(0,min(w-1,int(u*w)));y=max(0,min(h-1,int((1-v)*h)))
    off=(y*w+x)*4;r,g,b,a=data[off:off+4]
    if tint==(1.,1.,1.):return r,g,b,a
    return tuple(max(0,min(255,round(value*c))) for value,c in zip((r,g,b),tint))+(a,)


def summarize(data,w,h):
    # Preserve real transparency separately; palette reports visible colors.
    visible=sum(data[i]>25 for i in range(3,len(data),4))
    if not visible:return None
    opaque=bytearray(data)
    for i in range(3,len(data),4):opaque[i]=255 if data[i]>25 else 0
    result=summarize_pixels(w,h,[bytes(opaque[i:i+w*4]) for i in range(0,len(opaque),w*4)],visible_planes=False)
    if not result:return None
    return {'palette':result['palette'],'other_share':result['other_share'],'pixel_samples':visible,'coverage':round(visible/(w*h),3),
            'translucent_share':round(sum(25<data[i]<250 for i in range(3,len(data),4))/visible,3)}


def raster(tris,bounds,textures,axes):
    a,b,d,sign=axes;lo,hi=bounds
    da,db=hi[a]-lo[a],hi[b]-lo[b]
    if min(da,db)<1e-8:return bytes(RES*RES*4)
    # Each axis uses its own bounding extent; the coverage measures projected
    # silhouette inside that rectangle, not size relative to a Minecraft block.
    buf=bytearray(RES*RES*4);depth=[-math.inf]*(RES*RES)
    for tex,positions,uv,colors in tris:
        p=[((v[a]-lo[a])*RES/da,(v[b]-lo[b])*RES/db,v[d]*sign) for v in positions]
        x0,y0,z0=p[0];x1,y1,z1=p[1];x2,y2,z2=p[2]
        det=(x1-x0)*(y2-y0)-(y1-y0)*(x2-x0)
        if abs(det)<1e-9:continue
        xlo=max(0,math.ceil(min(x0,x1,x2)-.5));xhi=min(RES-1,math.floor(max(x0,x1,x2)-.5))
        ylo=max(0,math.ceil(min(y0,y1,y2)-.5));yhi=min(RES-1,math.floor(max(y0,y1,y2)-.5))
        if xlo>xhi or ylo>yhi:continue
        texture=textures.get(tex)
        for y in range(ylo,yhi+1):
            for x in range(xlo,xhi+1):
                dx=x+.5-x0;dy=y+.5-y0
                q=(dx*(y2-y0)-dy*(x2-x0))/det;r=((x1-x0)*dy-(y1-y0)*dx)/det;s=1-q-r
                if min(q,r,s)<-1e-7:continue
                idx=y*RES+x;z=s*z0+q*z1+r*z2
                # Later coplanar overlays reproduce captured render ordering.
                if z<depth[idx]-1e-7:continue
                u=s*uv[0][0]+q*uv[1][0]+r*uv[2][0];v=s*uv[0][1]+q*uv[1][1]+r*uv[2][1]
                tint=colors[0] if colors[0]==colors[1]==colors[2] else tuple(s*colors[0][i]+q*colors[1][i]+r*colors[2][i] for i in range(3))
                pixel=sample(texture,u,v,tint)
                if pixel[3]<=25:continue
                depth[idx]=z;buf[idx*4:idx*4+4]=bytes(pixel)
    return bytes(buf)


def analyze(asset,read,textures=None):
    textures=textures or Textures(read);kind=asset.get('kind','unknown')
    base={'source':'nei3d_exact','model_kind':kind,'scope':'Sampled verified NEI model in local axes; not world placement, material or gameplay properties.'}
    if kind in FLAT:
        w,h,pixels=textures.get(asset['texture']);palette=summarize(pixels,w,h)
        return {**base,**(palette or {}),'geometry_type':'flat','faces':{},'dimensions':None}
    tris=list(islice(model_triangles(asset,read),MAX_TRIANGLES+1))
    if not tris or len(tris)>MAX_TRIANGLES:return {**base,'geometry_type':'unknown','faces':{},'reason':'unsupported_or_complex_model'}
    lo=[min(p[i] for _,pos,_,_ in tris for p in pos) for i in range(3)];hi=[max(p[i] for _,pos,_,_ in tris for p in pos) for i in range(3)]
    if not all(math.isfinite(x) and abs(x)<1e7 for x in lo+hi):raise ValueError('Invalid geometry')
    dim=[round(y-x,5) for x,y in zip(lo,hi)];largest=max(dim)
    if largest<=0:return {**base,'geometry_type':'unknown','faces':{}}
    shape='cross' if kind=='cross' else 'panel' if kind=='plane' or min(dim)/largest<.12 else 'volume'
    faces={};images=[]
    for name,axes in AXES.items():
        pixels=raster(tris,(lo,hi),textures,axes);summary=summarize(pixels,RES,RES)
        if summary:faces[name]=summary;images.append(pixels)
    if shape=='volume' and min(dim)/largest>.88:
        # Determine cube-like geometry from surface area at six bounds,
        # independent of alpha (a glass block is still cubical).
        projected={}
        for name,(a,b,d,sign) in AXES.items():
            edge=hi[d] if sign>0 else lo[d];area=0.
            for _,p,_,_ in tris:
                if all(abs(v[d]-edge)<largest*1e-4 for v in p):
                    area+=abs((p[1][a]-p[0][a])*(p[2][b]-p[0][b])-(p[1][b]-p[0][b])*(p[2][a]-p[0][a]))/2
            projected[name]=area/(dim[a]*dim[b])
        if all(v>.88 for v in projected.values()):shape='cube_like'
    merged=summarize(b''.join(images),RES,RES*len(images)) if images else None
    return {**base,**(merged or {}),'geometry_type':shape,'dimensions':dim,'faces':faces,'sample_resolution':RES,'triangles':len(tris)}
