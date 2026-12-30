"""Convert the verified viewer asset formats into textured triangles in model axes."""
from __future__ import annotations

import json
import math

# Same order as Three.js BoxGeometry: +X, -X, +Y, -Y, +Z, -Z.
DIRECTIONS = ('right', 'left', 'top', 'bottom', 'front', 'back')
FLAT = {'sprite', 'inventory_sprite', 'cutout_panel'}
MAX_TRIANGLES = 40000
WHITE = (1., 1., 1.)


def box(center, size, textures, rotation=None, clip=False, uv_faces=None):
    """Use viewer UV orientation, including its clipped facade mapping."""
    cx,cy,cz=center; x,y,z=(v/2 for v in size)
    verts=[[(x,-y,z),(x,-y,-z),(x,y,-z),(x,y,z)],
           [(-x,-y,-z),(-x,-y,z),(-x,y,z),(-x,y,-z)],
           [(-x,y,z),(x,y,z),(x,y,-z),(-x,y,-z)],
           [(-x,-y,-z),(x,-y,-z),(x,-y,z),(-x,-y,z)],
           [(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],
           [(x,-y,-z),(-x,-y,-z),(-x,y,-z),(x,y,-z)]]
    for i,points in enumerate(verts):
        if not textures[i]:continue
        pos=[(a+cx,b+cy,c+cz) for a,b,c in points]
        if clip:
            uv=[[(.5-c,.5+b),(.5+c,.5+b),(.5+a,.5-c),(.5+a,.5+c),(.5+a,.5+b),(.5-a,.5+b)][i] for a,b,c in pos]
        else:uv=[(0,0),(1,0),(1,1),(0,1)]
        if uv_faces and uv_faces[i]:
            u0,v0,u1,v1=uv_faces[i];uv=[(u0,v0),(u1,v0),(u1,v1),(u0,v1)]
        if rotation:pos=[rotate(p,rotation,center) for p in pos]
        for tri in ((0,1,2),(0,2,3)):
            yield textures[i],tuple(pos[j] for j in tri),tuple(uv[j] for j in tri),(WHITE,)*3


def rotate(p, rotation, origin):
    x,y,z=(p[i]-origin[i] for i in range(3))
    a,b,c=(math.radians(v) for v in rotation)
    # Three.js Euler XYZ (matrix R_x R_y R_z).
    x,y=x*math.cos(c)-y*math.sin(c),x*math.sin(c)+y*math.cos(c)
    x,z=x*math.cos(b)+z*math.sin(b),-x*math.sin(b)+z*math.cos(b)
    y,z=y*math.cos(a)-z*math.sin(a),y*math.sin(a)+z*math.cos(a)
    return x+origin[0],y+origin[1],z+origin[2]


def plane(texture, axis='vertical', angle=0, offset=0):
    if not texture:return
    if axis=='horizontal':points=[(-.5,-.49,-.5),(.5,-.49,-.5),(.5,-.49,.5),(-.5,-.49,.5)]
    else:
        w=.69 if angle else .5
        points=[rotate(p,(0,angle,0),(0,0,0)) for p in [(-w,-.5+offset,0),(w,-.5+offset,0),(w,.5+offset,0),(-w,.5+offset,0)]]
    uv=((0,0),(1,0),(1,1),(0,1))
    for tri in ((0,1,2),(0,2,3)):
        yield texture,tuple(points[j] for j in tri),tuple(uv[j] for j in tri),(WHITE,)*3


def model_triangles(asset, read):
    kind=asset.get('kind'); texture=asset.get('texture')
    if kind in {'runtime_mesh','geo_mesh','source_mesh','mesh'}:
        data=json.loads(read(asset['model']))
        parts=data.get('parts', [data])
        for part in parts:
            pos=part['positions'];uv=part['uv'];colors=part.get('colors') if kind=='runtime_mesh' else None
            indices=part['indices']; tex=part.get('texture',texture)
            if not tex:continue
            for i in range(0,len(indices)-2,3):
                tri=indices[i:i+3]
                yield tex,tuple(pos[j] for j in tri),tuple(uv[j] for j in tri),tuple(colors[j] for j in tri) if colors else (WHITE,)*3
    elif kind in {'cube','recovered_cube'}:
        yield from box((0,0,0),(1,asset.get('height',1),1),asset.get('faces') or [texture]*6)
    elif kind=='shape':
        for b in asset.get('boxes',[]):
            yield from box(b['center'],b['size'],b.get('faces') or [b.get('texture',texture)]*6,b.get('rotation'),asset.get('uvClip') is True or str(asset.get('method','')).startswith('nbt-'))
    elif kind=='cross':
        layers=asset.get('layers') or [texture]
        for i,tex in enumerate(layers):
            for angle in (45,-45):yield from plane(tex,angle=angle,offset=i-(len(layers)-1)/2)
    elif kind=='plane':
        yield from plane(texture,asset.get('axis','vertical'))
    elif kind=='microblock':
        for b in asset.get('boxes',[]):yield from box(b[:3],b[3:],[texture]*6)
    elif kind=='obj':
        positions=[];uv=[]
        for line in read(asset['model']).decode('utf-8',errors='strict').splitlines():
            parts=line.split()
            if not parts:continue
            if parts[0]=='v':positions.append(tuple(map(float,parts[1:4])))
            elif parts[0]=='vt':uv.append(tuple(map(float,parts[1:3])))
            elif parts[0]=='f':
                face=[]
                for item in parts[1:]:
                    ids=item.split('/')
                    if len(ids)<2 or not ids[1]:face=[];break
                    v,t=int(ids[0]),int(ids[1]);face.append((positions[v-1 if v>0 else v],uv[t-1 if t>0 else t]))
                for j in range(1,len(face)-1):
                    tri=[face[0],face[j],face[j+1]]
                    yield texture,tuple(p for p,_ in tri),tuple(t for _,t in tri),(WHITE,)*3
    elif kind=='json':
        model=json.loads(read(asset['model']));texmap=asset.get('texmap',{});res=model.get('resolution',{'width':16,'height':16})
        for el in model.get('elements',[]):
            lo,hi=el['from'],el['to'];center=[(a+b)/32 for a,b in zip(lo,hi)];size=[(b-a)/16 for a,b in zip(lo,hi)]
            names=('east','west','up','down','south','north');faces=el.get('faces',{});maps=[];uvs=[]
            for name in names:
                detail=faces.get(name,{});maps.append(texmap.get(str(detail.get('texture','')).lstrip('#')))
                u=detail.get('uv');uvs.append([u[0]/res['width'],1-u[3]/res['height'],u[2]/res['width'],1-u[1]/res['height']] if u else None)
            r=el.get('rotation');rotation=None;origin=center
            if isinstance(r,dict) and r.get('axis') in ('x','y','z'):
                rotation=[0,0,0];rotation['xyz'.index(r['axis'])]=r.get('angle',0);origin=[x/16 for x in r.get('origin',[8,8,8])]
            elif isinstance(r,list):rotation=r;origin=[x/16 for x in el.get('origin',[8,8,8])]
            for tex,pos,uv,col in box(center,size,maps,uv_faces=uvs):
                yield tex,tuple(rotate(p,rotation,origin) for p in pos) if rotation else pos,uv,col
