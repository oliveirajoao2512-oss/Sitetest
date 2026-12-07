"""Etiqueta NEO Polímeros 5x5 cm - COTOVELO 90° BORRACHA PRETO (PN 081.01.0298.01)."""
import io
from PIL import Image, ImageChops
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.graphics.barcode import code128
from reportlab.pdfgen import canvas

ORANGE = HexColor("#E8761E"); DARK = HexColor("#3A3A3C"); GRAY = HexColor("#8A8A8E")
W, H = 50*mm, 50*mm
PN, DESC = "081.01.0298.01", "COTOVELO 90° BORRACHA PRETO"

im = Image.open("logo_neo_original.png").convert("RGB")
bbox = ImageChops.invert(im.convert("L")).point(lambda p: 255 if p > 25 else 0).getbbox()
im = im.crop(bbox); im = im.resize((im.width*8, im.height*8), Image.LANCZOS)
buf = io.BytesIO(); im.save(buf, "PNG"); buf.seek(0)
LOGO = ImageReader(buf); LR = im.width/im.height

def etiqueta(c, x, y):
    c.saveState(); c.translate(x, y)
    c.setFillColor(white); c.setStrokeColor(HexColor("#C9C9CC")); c.setLineWidth(.6)
    c.roundRect(0, 0, W, H, 2*mm, fill=1, stroke=1)
    c.setFillColor(ORANGE); c.rect(0, H-2*mm, W, 2*mm, fill=1, stroke=0)
    lh = 9*mm; lw = lh*LR
    c.drawImage(LOGO, (W-lw)/2, H-3.2*mm-lh, width=lw, height=lh)
    c.setStrokeColor(ORANGE); c.setLineWidth(1); c.line(4*mm, 34.5*mm, W-4*mm, 34.5*mm)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 6); c.drawCentredString(W/2, 31*mm, "PN")
    fs = 15
    while c.stringWidth(PN, "Helvetica-Bold", fs) > W-8*mm and fs > 8: fs -= .5
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", fs); c.drawCentredString(W/2, 25.3*mm, PN)
    c.setFillColor(ORANGE); c.rect(W/2-6*mm, 22.5*mm, 12*mm, .9*mm, fill=1, stroke=0)
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 10.5)
    c.drawCentredString(W/2, 17.3*mm, "COTOVELO 90°"); c.drawCentredString(W/2, 13*mm, "BORRACHA PRETO")
    bw = .3*mm
    bc = code128.Code128(PN, barHeight=5*mm, barWidth=bw, quiet=False)
    while bc.width > W-8*mm: bw -= .01*mm; bc = code128.Code128(PN, barHeight=5*mm, barWidth=bw, quiet=False)
    bc.drawOn(c, (W-bc.width)/2, 6.3*mm)
    c.setFillColor(DARK); c.rect(0, 0, W, 4.2*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 5.5); c.drawCentredString(W/2, 1.4*mm, "NEO POLÍMEROS")
    c.restoreState()

c = canvas.Canvas("etiqueta_cotovelo_5x5.pdf", pagesize=(W, H)); etiqueta(c, 0, 0); c.save()

# A4: 4 colunas x 5 linhas = 20 etiquetas
c = canvas.Canvas("etiqueta_cotovelo_5x5_A4.pdf", pagesize=A4)
mx = (A4[0]-4*W)/2; my = (A4[1]-5*H)/2
for k in range(20):
    etiqueta(c, mx+(k % 4)*W, A4[1]-my-(k//4+1)*H)
c.save()
