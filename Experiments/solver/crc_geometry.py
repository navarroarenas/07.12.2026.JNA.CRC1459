"""Original, continuously connected CRC1459 stroke cavity. No font or bypass rail.
All geometry defined in units of the 260x148 base domain. Raster at requested mesh.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

def make(scale):
    nx,ny=260*scale,148*scale; im=Image.new('L',(nx,ny)); d=ImageDraw.Draw(im)
    def stroke(points,w=3.8):
        pts=[(round(x*scale),round(y*scale)) for x,y in points]; r=w*scale/2
        d.line(pts,fill=255,width=max(1,round(w*scale)),joint='curve')
        for x,y in pts:d.ellipse((round(x-r),round(y-r),round(x+r),round(y+r)),fill=255)
    # Rounded C curves, legible handwritten forms with independent local joins.
    starts=[57,78,99,120,141,162,183]
    def glyph(i,pts,w=3.8):stroke([(starts[i]+x,49+y) for x,y in pts],w)
    C=[(16,6),(13,2),(8,0),(4,2),(1,8),(0,17),(0,28),(2,36),(6,41),(12,42),(16,37)]
    glyph(0,C);glyph(1,[(0,42),(0,1),(9,1),(14,4),(16,9),(15,15),(11,19),(0,19)]);glyph(1,[(7,19),(16,42)]);glyph(2,C)
    glyph(3,[(1,12),(8,2),(8,42)]);glyph(3,[(1,42),(16,42)])
    glyph(4,[(12,0),(0,27),(17,27)]);glyph(4,[(12,0),(12,42)])
    glyph(5,[(16,1),(1,1),(1,20),(9,19),(14,22),(16,28),(15,35),(11,40),(5,42),(0,38)])
    glyph(6,[(15,19),(10,22),(5,21),(1,17),(0,10),(2,4),(7,0),(12,1),(16,6),(17,13),(16,28),(13,36),(8,42)])
    # Local narrow connections at neighboring stroke tips; deliberately staggered.
    for a,b in [((54,90),(57,82)),((73,86),(78,87)),((94,91),(99,85)),((115,86),(121,91)),((136,91),(141,76)),((158,76),(163,69)),((178,77),(184,66)),((199,62),(205,57))]:stroke([a,b],2.7)
    glyph=np.asarray(im)>0;glyph[:,:54*scale]=False;glyph[:,206*scale:]=False
    # Verify the full lettering is one four-connected domain and reaches both ports.
    lab,n=ndimage.label(glyph);assert n==1, f'{n} disconnected glyph regions';assert glyph[82*scale:98*scale,54*scale].any();assert glyph[49*scale:65*scale,206*scale-1].any();return glyph
if __name__=='__main__':
    Image.fromarray(make(5).astype('uint8')*255).save('Experiments/crc_mask_v3.png')
