import { expect, test } from "vitest";
import { missingPdfText } from "@/lib/export/pdf-reading-order";

const source = "= José Núñez\n== Experience\n- Built an API\n2022 – 2025\n== Education";
test("RF-21 highlights names, headings, dates and bullets absent from PDF text", () => {
  expect(missingPdfText(source, [["Experience", "2022"]])).toEqual(["José Núñez", "Built an API", "2025", "Education"]);
});

test("line wrapping, normalized accents and case are not omissions", () => {
  expect(missingPdfText(source, [["Jose\u0301 Nu\u0301n\u0303ez", "EXPERIENCE", "• Built an", "API", "2022-2025"], ["Education"]])).toEqual([]);
});
