"""Etiquetas NEO Polímeros 10x10 cm - componentes das estruturas (EN0105)."""
import io
from PIL import Image, ImageChops
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.graphics.barcode import code128
from reportlab.pdfgen import canvas

ORANGE = HexColor("#E8761E"); DARK = HexColor("#3A3A3C"); GRAY = HexColor("#8A8A8E")
W, H = 100*mm, 100*mm

PAIS = {
 "A": "10001050901C", "B": "10001051001C", "C": "10001051601B",
 "D": "10002002101",  "E": "10002002401B",
}
# componente -> itens pai (conforme estruturas EN0105)
USO = {
 "08002019801": "AB", "08002019901": "AB", "08002020001": "A", "08002020101": "BCE",
 "08002020201": "ABCDE", "08002020301": "ABCDE", "08002021501": "CDE", "08002021601": "CDE",
 "08002027301": "D", "08002038901": "D", "08101037201": "A", "08101037301": "B",
 "08101037401": "CE", "08101037501": "CE",
}

COMPONENTES = [
 ("08002019801", "RESERVATORIO GEM BCAR HB/NB SUPERIOR"),
 ("08002019901", "RESERVATORIO GEM BCAR HB/NB INFERIOR"),
 ("08002020001", "BOMBA SIMPLES GEM BCAR NB"),
 ("08002020101", "BOMBA DUPLA GEM BCAR HB"),
 ("08002020201", "GROMMET BOMBA GEM BCAR / BSUV"),
 ("08002020301", "GROMMET TUBO GEM BCAR / BSUV"),
 ("08002021501", "RESERVATORIO GEM BSUV - SUPERIOR"),
 ("08002021601", "RESERVATORIO GEM BSUV - INFERIOR"),
 ("08002027301", "BOMBA SIMPLES JCCC1 - 1999-1WP0130EN"),
 ("08002038901", "MANGUEIRA DIANTEIRA - RESERVATORIO GEM JCCC1"),
 ("08101037201", "MANGUEIRA ASM - WSWA PUMP"),
 ("08101037301", "MANGUEIRA ASM-R / WDO WA SOLV CNTNR"),
 ("08101037401", "MANGUEIRA ASM-WSWA PUMP"),
 ("08101037501", "MANGUEIRA ASM-R / WDO WA SOLV CNTNR"),
]

im = Image.open("logo_neo_original.png").convert("RGB")
bbox = ImageChops.invert(im.convert("L")).point(lambda p: 255 if p > 25 else 0).getbbox()
im = im.crop(bbox); im = im.resize((im.width*10, im.height*10), Image.LANCZOS)
buf = io.BytesIO(); im.save(buf, "PNG"); buf.seek(0)
LOGO = ImageReader(buf); LR = im.width/im.height

def etiqueta(c, x, y, cod, desc):
    c.saveState(); c.translate(x, y)
    c.setFillColor(white); c.setStrokeColor(HexColor("#C9C9CC")); c.setLineWidth(.8)
    c.roundRect(0, 0, W, H, 3*mm, fill=1, stroke=1)
    c.setFillColor(ORANGE); c.rect(0, H-4*mm, W, 4*mm, fill=1, stroke=0)
    lh = 13*mm; lw = lh*LR
    c.drawImage(LOGO, (W-lw)/2, 81*mm, width=lw, height=lh)
    c.setStrokeColor(ORANGE); c.setLineWidth(1.6); c.line(8*mm, 78.5*mm, W-8*mm, 78.5*mm)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 8); c.drawCentredString(W/2, 74*mm, "CÓDIGO")
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 32); c.drawCentredString(W/2, 64*mm, cod)
    c.setFillColor(ORANGE); c.rect(W/2-12*mm, 60.5*mm, 24*mm, 1.4*mm, fill=1, stroke=0)
    # descrição centrada na faixa 48..58 mm
    maxw = W-16*mm
    for fs in (17, 15, 13, 11):
        lines = simpleSplit(desc, "Helvetica-Bold", fs, maxw)
        if len(lines) <= 2: break
    lead = fs*1.15*0.3528*mm
    ytxt = 53*mm + (len(lines)-1)*lead/2 - fs*0.3528*mm*0.35
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", fs)
    for i, ln in enumerate(lines): c.drawCentredString(W/2, ytxt - i*lead, ln)
    # código de barras
    bw = .45*mm
    bc = code128.Code128(cod, barHeight=7*mm, barWidth=bw, quiet=False)
    while bc.width > W-16*mm: bw -= .01*mm; bc = code128.Code128(cod, barHeight=7*mm, barWidth=bw, quiet=False)
    bc.drawOn(c, (W-bc.width)/2, 38*mm)
    # caixa do(s) item(ns) pai
    c.setFillColor(HexColor("#F4F4F5")); c.setStrokeColor(HexColor("#C9C9CC")); c.setLineWidth(.6)
    c.roundRect(8*mm, 8.5*mm, W-16*mm, 26*mm, 2*mm, fill=1, stroke=1)
    c.setFillColor(ORANGE); c.rect(8*mm, 8.5*mm+26*mm-1.8*mm, W-16*mm, 1.8*mm, fill=1, stroke=0)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 8)
    c.drawCentredString(W/2, 28.5*mm, "ITEM PAI (PN) - USADO EM")
    pns = [PAIS[k] for k in USO[cod]]
    rows = [pns[i:i+2] for i in range(0, len(pns), 2)]
    colw = (W-16*mm)/2
    if len(rows) == 1 and len(rows[0]) == 1: fs2, ys = 15, [18.5*mm]
    elif len(rows) == 1: fs2, ys = 12.5, [19*mm]
    elif len(rows) == 2: fs2, ys = 12.5, [23*mm, 15*mm]
    else: fs2, ys = 12, [23.5*mm, 17.5*mm, 11.5*mm]
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", fs2)
    for r, row in enumerate(rows):
        x0 = 8*mm + (2-len(row))*colw/2
        for j, p in enumerate(row): c.drawCentredString(x0 + (j+.5)*colw, ys[r], p)
    c.setFillColor(DARK); c.rect(0, 0, W, 6*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 9); c.drawCentredString(W/2, 2*mm, "NEO POLÍMEROS · IDENTIFICAÇÃO DE COMPONENTE")
    c.restoreState()

c = canvas.Canvas("etiquetas_componentes_10x10_individual.pdf", pagesize=(W, H))
for it in COMPONENTES: etiqueta(c, 0, 0, *it); c.showPage()
c.save()

c = canvas.Canvas("etiquetas_componentes_10x10_A4.pdf", pagesize=A4)
mx = (A4[0]-2*W)/2; my = (A4[1]-2*H)/2
for i, it in enumerate(COMPONENTES):
    k = i % 4
    if i and k == 0: c.showPage()
    etiqueta(c, mx+(k % 2)*W, A4[1]-my-(k//2+1)*H, *it)
c.save()
