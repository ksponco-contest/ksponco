"""Rasterize the mapped pedestrian surfaces for visitor directions, in local metres."""
import base64
import json
import math
from pathlib import Path
import numpy as np
from shapely import intersects_xy, prepare
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

def build():
    data=json.loads(Path("public/data/park.json").read_text())
    areas=[];obstacles=[]
    for layer in data["layers"]:
        for ring,holes in zip(layer["polygons"],layer["holes"]):
            poly=Polygon(ring,holes).buffer(0)
            if layer["kind"] in ("path","plaza"):areas.append(poly)
            if layer["kind"]=="water":obstacles.append(poly)
    for l in data["lines"]:
        if l["kind"]=="footway":areas.append(LineString(l["points"]).buffer(l["width"]/2))
    obstacles.extend(Polygon(b["footprint"][0],b["footprint"][1:]).buffer(.4) for b in data["buildings"])
    surface=unary_union(areas).intersection(Polygon(data["boundary"])).difference(unary_union(obstacles))
    # Bridge decks cross the water obstacles; the 북2문 road bridge carries the footway too.
    decks=[LineString(l["points"]).buffer(l["width"]/2,cap_style="flat") for l in data["lines"] if l.get("bridge")]
    surface=surface.union(unary_union(decks).intersection(Polygon(data["boundary"])))
    prepare(surface)
    x,z,xx,zz=surface.bounds
    x,z=math.floor(x),math.floor(z);step=1
    cols=math.ceil((xx-x)/step)+1;rows=math.ceil((zz-z)/step)+1
    mask=intersects_xy(surface,x+np.arange(cols)[None,:]*step,z+np.arange(rows)[:,None]*step)
    payload=dict(x=x,z=z,step=step,cols=cols,rows=rows,bits=base64.b64encode(np.packbits(mask,bitorder="little").tobytes()).decode())
    Path("public/data/walk-network.json").write_text(json.dumps(payload,separators=(",",":")))
if __name__=="__main__":build()
