# Generates a small 4-page stand-in PDF for the QA reader screenshot.
# Writes: uploads/<documentId>.pdf  (id passed as argv[1])
import sys, os
sys.path.insert(0, "/home/z/my-project")
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak

doc_id = sys.argv[1]
out = f"/home/z/my-project/uploads/{doc_id}.pdf"
os.makedirs("/home/z/my-project/uploads", exist_ok=True)

styles = getSampleStyleSheet()
title_s = ParagraphStyle("T", parent=styles["Title"], fontSize=20, leading=26, spaceAfter=18)
author_s = ParagraphStyle("A", parent=styles["Normal"], alignment=1, fontSize=11, spaceAfter=6)
body_s = ParagraphStyle("B", parent=styles["BodyText"], fontSize=10.5, leading=16, spaceAfter=10)
h2 = ParagraphStyle("H", parent=styles["Heading2"], fontSize=14, spaceBefore=14, spaceAfter=8)

story = [
    Paragraph("Attention Is All You Need", title_s),
    Paragraph("Vaswani et al. (QA fixture copy for screenshots)", author_s),
    Spacer(1, 1 * cm),
    Paragraph("Abstract", h2),
    Paragraph("The dominant sequence transduction models are based on recurrent or convolutional networks. We propose a new architecture, the Transformer, which dispenses with recurrence and convolutions entirely and relies solely on attention mechanisms. On two machine translation tasks these models reach new state of the art quality while being far more parallel to train.", body_s),
    Paragraph("1 Introduction", h2),
    Paragraph("Recurrent networks process tokens one at a time, which limits parallelism inside a training example and makes long range dependencies costly to carry. Attention has always been part of the encoder decoder stack, but until now it sat between a recurrent backbone.", body_s),
    Paragraph("2 Background", h2),
    Paragraph("Self attention connects all positions of a single sequence with a constant number of sequentially executed steps. Convolutional models need O(k) steps to relate distant positions, self attention needs one. This property makes attention attractive both for accuracy and for training throughput on modern accelerators.", body_s),
    PageBreak(),
    Paragraph("3 Model architecture", h2),
    Paragraph("The stack repeats a block built from multi head self attention and a position wise feed forward network, each wrapped in a residual connection with layer normalization. Positional encodings inject order information, since the attention itself is permutation invariant.", body_s),
    Paragraph("3.2 Scaled dot product attention", h2),
    Paragraph("Queries and keys of dimension dk are dotted, scaled by 1 over sqrt(dk), passed through a softmax and multiplied by the values. The scaling keeps the softmax gradients healthy for the large key dimensions used in practice. Multi head attention runs h of these in parallel with learned projections, letting the model attend to different representation subspaces at once.", body_s),
    Paragraph("3.3 Positional encodings", h2),
    Paragraph("Sinusoidal encodings of different frequencies are added to the embeddings. Each position maps to a unique signal, and relative offsets stay expressible with linear functions, which lets the model generalize to sequence lengths unseen in training.", body_s),
    PageBreak(),
    Paragraph("4 Experiments", h2),
    Paragraph("On WMT 2014 English to German the big model reaches 28.4 BLEU, improving over the best previously reported ensembles. On English to French it reaches 41.8 BLEU, training in under four days on eight GPUs.", body_s),
    Paragraph("5 Results", h2),
    Paragraph("The Transformer generalizes beyond translation: parsing, document summarization and even image recognition variants adopt the same block. Attention maps trained on translation show interpretable heads that track syntactic structure.", body_s),
    Paragraph("6 Conclusion", h2),
    Paragraph("Replacing recurrence with attention produces models that train faster, scale better and read better. The architecture became the foundation for the generation of language models that followed.", body_s),
    PageBreak(),
    Paragraph("Appendix: training details", h2),
    Paragraph("Adam optimizer with warmup over 4000 steps, residual dropout 0.1, label smoothing 0.1. Base model: 6 layers, 512 model dimension, 8 heads. Big model: 6 layers, 1024 model dimension, 16 heads, 2048 feed forward dimension.", body_s),
]

doc = SimpleDocTemplate(out, pagesize=A4, topMargin=2.2 * cm, bottomMargin=2 * cm, leftMargin=2.4 * cm, rightMargin=2.4 * cm)
doc.build(story)
print("wrote", out)
