"""Generate fictional label proofs independently of the JavaScript reader."""
from pathlib import Path
from io import BytesIO
import csv, os
from reportlab.pdfgen import canvas
from reportlab.graphics.barcode import createBarcodeDrawing
from reportlab.graphics import renderPDF
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from PIL import Image,ImageDraw,ImageFont
import fitz
P=Path(__file__).resolve().parents[1]
DEMO=P/'demo'; TEST=P/'tests'/'fixtures'; DEMO.mkdir(exist_ok=True); TEST.mkdir(exist_ok=True,parents=True)
FONT=os.getenv('DEMO_FONT',r'C:\Windows\Fonts\arial.ttf' if os.name=='nt' else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'); BOLD=os.getenv('DEMO_FONT_BOLD',r'C:\Windows\Fonts\arialbd.ttf' if os.name=='nt' else '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')
def raw(n):return f'95200000{n:04}'
def gt(raw):return raw+str((-sum(int(c)*(1 if i%2==0 else 3) for i,c in enumerate(raw)))%10)
A,B,C,D,E=[gt(raw(n)) for n in range(1,6)]
def label_text(c,x,y,txt,size,color,bold=False):
    f=ImageFont.truetype(BOLD if bold else FONT,round(size*4)); box=f.getbbox(txt)
    im=Image.new('RGBA',(max(1,box[2]-box[0]+4),max(1,box[3]-box[1]+4)));ImageDraw.Draw(im).text((2-box[0],2-box[1]),txt,font=f,fill=color)
    c.drawImage(ImageReader(im),x,y,width=im.width/4,height=im.height/4,mask='auto')
def bar(c,x,y,code,bw=.84,bh=38,txt=None):
    drawing=createBarcodeDrawing('EAN13',value=code[:-1],barWidth=bw,barHeight=bh,humanReadable=0,quiet=True)
    renderPDF.draw(drawing,c,x,y);c.setFillColor(HexColor('#161814'));c.setFont('Courier',8);c.drawCentredString(x+drawing.width/2,y-9,txt if txt is not None else code)
def page(c,title,actual,seed=1,print_text=None,empty=False,two=None):
    bg=['#e9eee2','#f1e7db','#ece7dd','#ece4e9'][(seed-1)%4]
    accent=['#325b38','#794f36','#655c3e','#784059'][(seed-1)%4]
    c.setFillColor(HexColor(bg));c.rect(0,0,265,151,stroke=0,fill=1)
    c.setFillColor(HexColor(accent));c.rect(0,140,265,11,stroke=0,fill=1)
    c.setStrokeColor(HexColor(accent));c.setLineWidth(.9);c.roundRect(6,6,253,129,4,0,0);c.line(13,79,251,79)
    label_text(c,13,121,'ФОРМА   /   ПРОБНАЯ СЕРИЯ',6,accent,True)
    label_text(c,12,88,title,24,accent,True)
    label_text(c,13,58,'Ароматическая свеча',7,accent)
    label_text(c,13,44,'120 г',9,accent,True)
    label_text(c,13,13,'ДЕМО · НЕ ДЛЯ ТИРАЖА',5,accent,True)
    if not empty:
        c.setFillColor(HexColor('#ffffff'));c.rect(135,12,113,60,stroke=0,fill=1)
        bar(c,144,26,actual,txt=print_text)
    if two:
        c.setFillColor(HexColor('#ffffff'));c.rect(11,28,112,48,stroke=0,fill=1);bar(c,17,40,two,.73,30)
def doc(path,pages):
    c=canvas.Canvas(str(path),pagesize=(265,151),invariant=True,pageCompression=1)
    c.setTitle('Fictional label proof / DEMO');c.setAuthor('Тираж.Сверка / synthetic')
    for args in pages:page(c,*args);c.showPage()
    c.save()
def toimg(path,png,rotate=None,jpeg=False):
    with fitz.open(path) as d:
        px=d[0].get_pixmap(matrix=fitz.Matrix(3,3),alpha=False)
        im=Image.frombytes('RGB',(px.width,px.height),px.samples)
        if rotate: im=im.transpose(rotate)
        im.save(png,quality=90) if jpeg else im.save(png,optimize=True)
doc(DEMO/'lineika.pdf',[('МЯТА',B,1),('КЕДР',A,2)])
doc(TEST/'flax.pdf',[('ЛЁН',C,3)])
toimg(TEST/'flax.pdf',DEMO/'len.png')
def writecsv(p,rows):
    with p.open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f,delimiter=';').writerows([['файл','страница','артикул','ean13','вариант'],*rows])
writecsv(DEMO/'manifest.csv',[['lineika.pdf',1,'SV-MINT',A,'Мята · 120 г'],['lineika.pdf',2,'SV-CEDAR',B,'Кедр · 120 г'],['len.png',1,'SV-FLAX',C,'Лён · 120 г']])
doc(TEST/'blind-text.pdf',[('МЯТА',B,1,A)])
doc(TEST/'blank.pdf',[('БЕЗ КОДА',D,4,None,True)])
doc(TEST/'two.pdf',[('ДВА КОДА',A,4,None,False,B)])
doc(TEST/'same-two.pdf',[('ДВА КОДА',A,4,None,False,A)])
doc(TEST/'zero.pdf',[('НОЛЬ',gt('012345000005'),2)])
toimg(TEST/'flax.pdf',TEST/'rotated.jpg',Image.Transpose.ROTATE_90,True)
toimg(TEST/'flax.pdf',TEST/'rotated180.png',Image.Transpose.ROTATE_180)
toimg(TEST/'flax.pdf',TEST/'rotated270.png',Image.Transpose.ROTATE_270)
(TEST/'corrupt.pdf').write_bytes(b'%PDF-1.6\nBroken synthetic document\n%%EOF')
with fitz.open(TEST/'flax.pdf') as d:
    d.save(TEST/'locked.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='demo-owner',user_pw='demo-view')
print('Synthetic EAN:',A,B,C,'leading zero:',gt('012345000005'))
# Multi-page vector stress specimen with two known swapped pairs.
# A different, independent encoder generates bars (not re-used by the app).
c=canvas.Canvas(str(TEST/'series32.pdf'),pagesize=(224,166),invariant=True,pageCompression=1)
c.setTitle('Synthetic proof set: 32 pages, 4 swaps')
codes=[gt(raw(n)) for n in range(101,133)]; perm=list(range(32));perm[3],perm[19]=perm[19],perm[3];perm[7],perm[15]=perm[15],perm[7]; rows=[]
for i in range(32):
    c.setFillColorCMYK(.03,.02,.08,.01);c.rect(0,0,224,166,fill=1,stroke=0)
    c.setFillColorCMYK(.35,.15,.4,.7);c.setFont('Helvetica-Bold',9);c.drawString(9,148,f'PROOF {i+1:02d} / SYNTHETIC  |  SV-{i+1:02d}')
    c.saveState();c.translate(108+(i%3)*3,82);c.rotate((i%4)*90)
    w=[.66,.82,.95,1.05][(i//2)%4];bh=[24,33,39][i%3]
    c.setFillColorCMYK(0,0,0,0);c.rect(-62,-32,124,68,fill=1,stroke=0)
    bar(c,-113*w/2,-bh/2,codes[perm[i]],w,bh)
    c.restoreState();c.showPage();rows.append(['series32.pdf',i+1,f'SV-{i+1:02d}',codes[i],f'Вариант {i+1:02d}'])
c.save();writecsv(TEST/'series32.csv',rows)
for sym,val,target in [('EAN8','9520001','ean8.pdf'),('QR','SYNTHETIC ONLY','qr-only.pdf')]:
    c=canvas.Canvas(str(TEST/target),pagesize=(210,140),invariant=True,pageCompression=1);c.setTitle('Synthetic symbol outside supported target')
    drawing=createBarcodeDrawing(sym,value=val,**({'barWidth':1.2,'barHeight':45} if sym=='EAN8' else {'width':65,'height':65}))
    renderPDF.draw(drawing,c,20,30);c.showPage();c.save()
