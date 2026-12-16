export const pageFonts = ['Georgia', 'Arial', 'Verdana', 'Courier New'];
export const pageFontSizes = [14, 16, 18, 22, 28, 36];
export const maxPageTextLength = 12000;
export const maxTextRunsLength = 220000;

const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const textStyle = (style = {}) => ({
  fontFamily: pageFonts.includes(style.fontFamily) ? style.fontFamily : pageFonts[0],
  fontSize: pageFontSizes.includes(Number(style.fontSize)) ? Number(style.fontSize) : 16,
  color: isColor(style.color) ? style.color : '#1f2937',
  bold: style.bold === true,
  italic: style.italic === true
});

const invalidRuns = 'The selected text formatting could not be saved.';

export const readTextRuns = (submitted, text) => {
  if (typeof submitted !== 'string' || submitted.length > maxTextRunsLength) throw invalidRuns;
  let runs;
  try {
    runs = JSON.parse(submitted);
  } catch {
    throw invalidRuns;
  }
  if (!Array.isArray(runs) || runs.length > text.length) throw invalidRuns;

  let length = 0;
  const checked = runs.map((run) => {
    if (!run || typeof run.text !== 'string' || !run.text.length ||
        !pageFonts.includes(run.fontFamily) || !pageFontSizes.includes(run.fontSize) ||
        !isColor(run.color) || typeof run.bold !== 'boolean' || typeof run.italic !== 'boolean') {
      throw invalidRuns;
    }
    length += run.text.length;
    if (length > text.length) throw invalidRuns;
    return {text: run.text, ...textStyle(run)};
  });

  if (checked.map((run) => run.text).join('') !== text) throw invalidRuns;
  return checked;
};
