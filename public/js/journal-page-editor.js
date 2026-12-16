const editor = document.querySelector('#journal-page-editor');
const fields = editor.elements;
const mediaLimit = Number(editor.dataset.mediaLimit);

const updateTextStyle = () => {
  fields.text.style.fontFamily = fields.fontFamily.value;
  fields.text.style.fontSize = fields.fontSize.value + 'px';
  fields.text.style.color = fields.color.value;
  fields.text.style.fontWeight = fields.bold.checked ? 'bold' : 'normal';
  fields.text.style.fontStyle = fields.italic.checked ? 'italic' : 'normal';
};

editor.querySelector('.journal-editor-options').addEventListener('input', updateTextStyle);
updateTextStyle();

const imageFile = document.querySelector('#journal-page-image');
const imageHelp = document.querySelector('#journal-page-media-help');
const imagePreview = document.querySelector('#journal-page-image-preview');
imageFile.disabled = false;

imageFile.addEventListener('change', () => {
  const [file] = imageFile.files;
  fields.imageData.value = '';
  imageFile.setCustomValidity('');
  imageHelp.textContent = '';
  imagePreview.hidden = true;
  imagePreview.replaceChildren();
  if (!file) return;

  if (file.size > mediaLimit || !['image/png', 'image/jpeg'].includes(file.type)) {
    const message = 'Choose a PNG or JPEG image up to 256 KB.';
    imageHelp.textContent = message;
    imageFile.setCustomValidity(message);
    return;
  }

  imageFile.setCustomValidity('Wait for the image to finish loading.');
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    if (imageFile.files[0] !== file) return;
    fields.imageData.value = reader.result;
    const image = new Image();
    image.className = 'journal-page-preview';
    image.alt = 'Selected image preview';
    image.src = reader.result;
    imagePreview.replaceChildren(image);
    imagePreview.hidden = false;
    imageFile.setCustomValidity('');
    if (fields.removeimage) fields.removeimage.checked = false;
  });
  reader.addEventListener('error', () => {
    if (imageFile.files[0] !== file) return;
    const message = 'Could not read the image. Choose the file again.';
    imageFile.setCustomValidity(message);
    imageHelp.textContent = message;
  });
  reader.readAsDataURL(file);
});

const drawing = document.querySelector('#journal-drawing');
const canvas = document.querySelector('#journal-drawing-canvas');
const preview = document.querySelector('#journal-saved-drawing');
const clearDrawing = document.querySelector('#clear-journal-drawing');
const drawingHelp = document.querySelector('#journal-drawing-help');
const context = canvas.getContext('2d');

if (context) {
  drawing.hidden = false;
  context.lineWidth = 3;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#24364b';

  let activePointer = null;
  let drawingChanged = false;
  const restoreDrawing = () => {
    if (!drawingChanged && preview.naturalWidth) context.drawImage(preview, 0, 0, canvas.width, canvas.height);
  };
  if (preview?.complete) restoreDrawing();
  else if (preview) preview.addEventListener('load', restoreDrawing, {once: true});

  const point = (event) => {
    const x = event.offsetX * canvas.width / canvas.clientWidth;
    const y = event.offsetY * canvas.height / canvas.clientHeight;
    return [x, y];
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || activePointer !== null) return;
    activePointer = event.pointerId;
    canvas.setPointerCapture(activePointer);
    const [x, y] = point(event);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + 0.01, y);
    context.stroke();
    fields.removedrawing.value = '';
    drawingChanged = true;
  });

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activePointer) return;
    context.lineTo(...point(event));
    context.stroke();
  });

  canvas.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === activePointer) activePointer = null;
  });

  clearDrawing.addEventListener('click', () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    activePointer = null;
    fields.drawingData.value = '';
    fields.removedrawing.value = 'on';
    drawingChanged = true;
    drawingHelp.textContent = '';
  });

  editor.addEventListener('submit', (event) => {
    if (!drawingChanged || fields.removedrawing.value === 'on') return;
    const drawingData = canvas.toDataURL('image/png');
    if (drawingData.length > Math.floor(mediaLimit / 3) * 4 + 22) {
      event.preventDefault();
      drawingHelp.textContent = 'The drawing is too large to save. Clear it and draw a simpler sketch.';
      return;
    }
    fields.drawingData.value = drawingData;
  });
}
