const textForm = document.querySelector('#journal-page-editor');
const richEditor = document.querySelector('#journal-rich-editor');
const textBox = document.querySelector('#journal-rich-text');
const toolbar = richEditor.querySelector('.journal-editor-options');
const formatStatus = document.querySelector('#journal-format-status');
const selection = window.getSelection();
const fontChoices = toolbar.querySelector('[data-format="fontName"]');
const sizeChoices = toolbar.querySelector('[data-format="fontSize"]');
const colorChoice = toolbar.querySelector('[data-format="foreColor"]');
const fontNames = [...fontChoices.options].map(({value}) => value);
const fontSizes = [...sizeChoices.options].map(({value}) => Number(value));
let selectedRange;

const rangeInEditor = () => {
  const range = selection.rangeCount && selection.getRangeAt(0);
  return range && textBox.contains(range.startContainer) && textBox.contains(range.endContainer)
    ? range
    : null;
};

const rgbToHex = (color) => {
  const channels = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return channels
    ? '#' + channels.slice(1).map((value) => Number(value).toString(16).padStart(2, '0')).join('')
    : '#1f2937';
};

const textStyle = (element) => {
  const style = getComputedStyle(element);
  const font = style.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
  const size = Number.parseFloat(style.fontSize);
  return {
    fontFamily: fontNames.includes(font) ? font : fontNames[0],
    fontSize: fontSizes.includes(size) ? size : 16,
    color: rgbToHex(style.color),
    bold: Number(style.fontWeight) >= 600 || style.fontWeight === 'bold',
    italic: style.fontStyle === 'italic' || style.fontStyle === 'oblique'
  };
};

const updateToolbar = () => {
  const range = rangeInEditor();
  if (!range) return;
  selectedRange = range.cloneRange();
  const start = range.startContainer;
  const style = textStyle(start.nodeType === Node.TEXT_NODE ? start.parentElement : start);
  fontChoices.value = style.fontFamily;
  sizeChoices.value = String(style.fontSize);
  colorChoice.value = style.color;
  for (const button of toolbar.querySelectorAll('button[data-format]')) {
    button.setAttribute('aria-pressed', document.queryCommandState(button.dataset.format));
  }
};

const format = (command, value = null) => {
  if (!selectedRange || selectedRange.collapsed || !textBox.contains(selectedRange.commonAncestorContainer)) {
    formatStatus.textContent = 'Highlight the text you want to format.';
    return;
  }

  const range = selectedRange;
  textBox.focus();
  selection.removeAllRanges();
  selection.addRange(range);
  document.execCommand('styleWithCSS', false, false);
  document.execCommand(command, false, value);
  formatStatus.textContent = '';
  updateToolbar();
};

document.addEventListener('selectionchange', updateToolbar);
document.addEventListener('focusin', (event) => {
  if (!richEditor.contains(event.target)) selectedRange = undefined;
});

toolbar.addEventListener('mousedown', (event) => {
  if (event.target.closest('button[data-format]')) event.preventDefault();
});
toolbar.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-format]');
  if (button) format(button.dataset.format);
});
toolbar.addEventListener('change', (event) => {
  const {format: command} = event.target.dataset;
  if (!command) return;
  const value = command === 'fontSize'
    ? fontSizes.indexOf(Number(event.target.value)) + 1
    : event.target.value;
  format(command, value);
});

textBox.addEventListener('keydown', (event) => {
  if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey) return;
  const command = {b: 'bold', i: 'italic'}[event.key.toLowerCase()];
  if (!command) return;
  event.preventDefault();
  updateToolbar();
  format(command);
});
textBox.addEventListener('paste', (event) => {
  event.preventDefault();
  document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
});
textBox.addEventListener('drop', (event) => event.preventDefault());

const collectRuns = () => {
  const runs = [];
  let lastStyle;
  const append = (text, element) => {
    if (!text) return;
    const style = textStyle(element);
    const signature = JSON.stringify(style);
    if (signature === lastStyle) runs.at(-1).text += text;
    else runs.push({text, ...style});
    lastStyle = signature;
  };

  const visit = (element) => {
    let previousBlock = false;
    for (const node of element.childNodes) {
      const block = node.nodeType === Node.ELEMENT_NODE && ['DIV', 'P'].includes(node.tagName);
      if (node.previousSibling && (block || previousBlock)) append('\n', element);

      if (node.nodeType === Node.TEXT_NODE) {
        append(node.data, element);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') {
          if (node.nextSibling) append('\n', element);
        } else {
          visit(node);
        }
      }
      previousBlock = block;
    }
  };

  visit(textBox);
  return runs;
};

textForm.addEventListener('submit', (event) => {
  const runs = collectRuns();
  const text = runs.map((run) => run.text).join('');
  const formatted = JSON.stringify(runs);
  if (text.length > Number(textForm.dataset.textLimit) || formatted.length > Number(textForm.dataset.formatLimit)) {
    event.preventDefault();
    textBox.focus();
    formatStatus.textContent = 'This page has too much text or formatting to save. Shorten it or use fewer styles.';
    return;
  }

  textForm.elements.text.value = text;
  textForm.elements.textRuns.value = formatted;
});

document.querySelector('#journal-plain-text').hidden = true;
richEditor.hidden = false;
