"""Etiqueta 5x5 cm - BANCADA DE TESTE - COTOVELO 90° BORRACHA PRETO - PN 081.01.0298.01 - PY 296."""
import io
from PIL import Image, ImageChops
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

ORANGE = HexColor("#E8761E"); DARK = HexColor("#3A3A3C"); GRAY = HexColor("#8A8A8E")
W, H = 50*mm, 50*mm
PN, PY = "081.01.0298.01", "PY 296"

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
    lh = 8*mm; lw = lh*LR
    c.drawImage(LOGO, (W-lw)/2, H-3*mm-lh, width=lw, height=lh)
    c.setStrokeColor(ORANGE); c.setLineWidth(1); c.line(4*mm, 36*mm, W-4*mm, 36*mm)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 6); c.drawCentredString(W/2, 32.7*mm, "PN")
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 15); c.drawCentredString(W/2, 27*mm, PN)
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 10.5)
    c.drawCentredString(W/2, 21*mm, "COTOVELO 90°"); c.drawCentredString(W/2, 16.8*mm, "BORRACHA PRETO")
    # selo PY
    c.setFillColor(ORANGE); c.roundRect(W/2-11*mm, 6.3*mm, 22*mm, 7*mm, 1.5*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 14); c.drawCentredString(W/2, 8.3*mm, PY)
    # rodapé
    c.setFillColor(DARK); c.rect(0, 0, W, 4.4*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 7); c.drawCentredString(W/2, 1.4*mm, "BANCADA DE TESTE")
    c.restoreState()

c = canvas.Canvas("etiqueta_bancada_teste_5x5.pdf", pagesize=(W, H)); etiqueta(c, 0, 0); c.save()
c = canvas.Canvas("etiqueta_bancada_teste_5x5_A4.pdf", pagesize=A4)
mx = (A4[0]-4*W)/2; my = (A4[1]-5*H)/2
for k in range(20): etiqueta(c, mx+(k % 4)*W, A4[1]-my-(k//4+1)*H)
c.save()
