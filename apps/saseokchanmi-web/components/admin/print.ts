/** 화면에서는 숨기고 인쇄할 때만 남기는 종이. 여러 종이가 있어도 마지막으로 누른 것만 나온다. */
export const printCss = (kind: string) => `
.print-${kind} { display: none; }
@media print {
  @page { size: A4; margin: 10mm; }
  body[data-print="${kind}"] > :not(.print-${kind}) { display: none !important; }
  body[data-print="${kind}"] > .print-${kind} { display: block; color: #000; background: #fff; font-size: 11pt; }
  .print-${kind} table { width: 100%; border-collapse: collapse; margin: 3mm 0; }
  .print-${kind} th, .print-${kind} td { border: 1px solid #000; padding: 1.5mm 2mm; text-align: left; vertical-align: top; }
}`;

export function openPrint(kind: string) {
  document.body.dataset.print = kind;
  window.print();
}
