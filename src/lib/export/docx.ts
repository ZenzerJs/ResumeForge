import {
  Document,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Packer,
  BorderStyle,
  convertInchesToTwip,
} from "docx";
import { ResumeFacts } from "@/lib/facts/types";
import { exportResumeSections } from "@/lib/export/resume-text";

export interface DocxExportOptions {
  facts?: ResumeFacts;
  title?: string;
}

/**
 * Generates an ATS-compliant single-column DOCX document Buffer.
 */
export async function generateAtsDocx(
  typstSource: string,
  options?: DocxExportOptions
): Promise<Uint8Array> {
  void options;
  const { candidateName, contactLine, sections } = exportResumeSections(typstSource);

  const docChildren: Paragraph[] = [];

  // 1. Candidate Name (Heading 1)
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: candidateName,
          bold: true,
          size: 32, // 16pt
          font: "Calibri",
          color: "111827",
        }),
      ],
    })
  );

  // 2. Contact Information Line
  if (contactLine) {
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [
          new TextRun({
            text: contactLine,
            size: 20, // 10pt
            font: "Calibri",
            color: "4B5563",
          }),
        ],
      })
    );
  }

  // 3. Sections
  for (const section of sections) {
    // Section Title (Heading 2 with bottom border)
    docChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
        border: {
          bottom: {
            color: "9CA3AF",
            space: 4,
            style: BorderStyle.SINGLE,
            size: 6,
          },
        },
        children: [
          new TextRun({
            text: section.title,
            bold: true,
            size: 24, // 12pt
            font: "Calibri",
            color: "1F2937",
          }),
        ],
      })
    );

    // Section Content Lines
    for (const line of section.lines) {
      const isBullet = /^[•\-*]\s+/.test(line);

      if (isBullet) {
        docChildren.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 60, after: 60 },
            children: [
              new TextRun({
                text: line.replace(/^[•\-*]\s+/, ""),
                size: 20, // 10pt
                font: "Calibri",
                color: "374151",
              }),
            ],
          })
        );
      } else {
        // Regular line / Subheader (e.g. Company | Title | Date)
        const isHeaderLine = line.includes("|") || line.includes("–") || line.includes(" - ");
        docChildren.push(
          new Paragraph({
            spacing: { before: isHeaderLine ? 120 : 60, after: 60 },
            children: [
              new TextRun({
                text: line,
                bold: isHeaderLine,
                size: 21, // 10.5pt
                font: "Calibri",
                color: isHeaderLine ? "111827" : "374151",
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(0.6),
              bottom: convertInchesToTwip(0.6),
              left: convertInchesToTwip(0.65),
              right: convertInchesToTwip(0.65),
            },
          },
        },
        children: docChildren,
      },
    ],
  });

  const packerWithBuffer = Packer as typeof Packer & {
    toBuffer?: (document: Document) => Promise<Uint8Array | ArrayBuffer>;
  };
  if (typeof packerWithBuffer.toBuffer === "function") {
    const buf = await packerWithBuffer.toBuffer(doc);
    return new Uint8Array(buf);
  }
  const blob = await Packer.toBlob(doc);
  const arrayBuffer = await blob.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}
