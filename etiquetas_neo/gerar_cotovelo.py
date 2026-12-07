"""Etiqueta NEO Polímeros 10x5 cm - COTOVELO 90° BORRACHA PRETO (PN 081.01.0298.01)."""
import io
from PIL import Image, ImageChops
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.graphics.barcode import code128
from reportlab.pdfgen import canvas

ORANGE = HexColor("#E8761E"); DARK = HexColor("#3A3A3C"); GRAY = HexColor("#8A8A8E")
W, H = 100*mm, 50*mm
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
    c.setFillColor(ORANGE); c.rect(0, H-2.2*mm, W, 2.2*mm, fill=1, stroke=0)
    lh = 11*mm; c.drawImage(LOGO, 5*mm, H-4.2*mm-lh, width=lh*LR, height=lh)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 6.5); c.drawRightString(W-5*mm, H-8*mm, "PN")
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 21); c.drawRightString(W-5*mm, H-16*mm, PN)
    c.setStrokeColor(ORANGE); c.setLineWidth(1.2); c.line(5*mm, 31*mm, W-5*mm, 31*mm)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 6.5); c.drawString(5*mm, 26.5*mm, "PEÇA")
    fs = 15.5
    while c.stringWidth(DESC, "Helvetica-Bold", fs) > W-10*mm-1.2*mm-3*mm and fs > 9: fs -= .5
    c.setFillColor(ORANGE); c.rect(5*mm, 18.2*mm, 1.2*mm, 6.4*mm, fill=1, stroke=0)
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", fs); c.drawString(8*mm, 19.8*mm, DESC)
    bc = code128.Code128(PN, barHeight=6.5*mm, barWidth=.4*mm, quiet=False)
    bc.drawOn(c, (W-bc.width)/2, 8.2*mm)
    c.setFillColor(DARK); c.rect(0, 0, W, 5.2*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 6.5)
    c.drawString(5*mm, 1.8*mm, "NEO POLÍMEROS"); c.drawRightString(W-5*mm, 1.8*mm, "IDENTIFICAÇÃO DE COMPONENTE")
    c.restoreState()

c = canvas.Canvas("etiqueta_cotovelo_10x5.pdf", pagesize=(W, H)); etiqueta(c, 0, 0); c.save()

c = canvas.Canvas("etiqueta_cotovelo_A4.pdf", pagesize=A4)
mx = (A4[0]-2*W)/2; my = (A4[1]-5*H)/2
for k in range(10):
    etiqueta(c, mx+(k % 2)*W, A4[1]-my-(k//2+1)*H)
c.save()
