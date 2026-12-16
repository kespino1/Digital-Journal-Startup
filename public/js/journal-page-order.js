const orderForm = document.querySelector('#journal-page-order');
const pageList = orderForm.querySelector('ol');
const saveOrder = orderForm.querySelector('button[type="submit"]');
const orderStatus = orderForm.querySelector('[role="status"]');
let draggedPage;
let dropTarget;

const syncOrder = (movedPage) => {
  const rows = [...pageList.children];
  orderForm.elements.pageOrder.value = rows.map((row) => row.dataset.pageId).join(',');
  saveOrder.disabled = orderForm.elements.pageOrder.value === orderForm.elements.originalOrder.value;
  rows.forEach((row, index) => {
    row.querySelector('[data-direction="up"]').setAttribute('aria-disabled', index === 0);
    row.querySelector('[data-direction="down"]').setAttribute('aria-disabled', index === rows.length - 1);
  });
  if (movedPage) {
    const title = movedPage.querySelector('.page-reorder-title').textContent;
    orderStatus.textContent = `${title} moved to position ${rows.indexOf(movedPage) + 1} of ${rows.length}.`;
  }
};

const clearDropTarget = () => {
  dropTarget?.removeAttribute('data-drop-position');
  dropTarget = undefined;
};

for (const row of pageList.children) {
  row.draggable = true;
  row.querySelector('.page-move-buttons').hidden = false;
  row.addEventListener('dragstart', (event) => {
    if (event.target !== row) {
      event.preventDefault();
      return;
    }
    draggedPage = row;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', row.dataset.pageId);
  });

  row.addEventListener('dragover', (event) => {
    if (!draggedPage || draggedPage === row) {
      clearDropTarget();
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== row) clearDropTarget();
    dropTarget = row;
    const bounds = row.getBoundingClientRect();
    row.dataset.dropPosition = event.clientY < bounds.top + bounds.height / 2 ? 'above' : 'below';
  });

  row.addEventListener('drop', (event) => {
    if (!draggedPage || dropTarget !== row) return;
    event.preventDefault();
    if (row.dataset.dropPosition === 'above') row.before(draggedPage);
    else row.after(draggedPage);
    syncOrder(draggedPage);
    clearDropTarget();
  });
}

pageList.addEventListener('dragend', () => {
  draggedPage = undefined;
  clearDropTarget();
});

pageList.addEventListener('dragleave', (event) => {
  if (!pageList.contains(event.relatedTarget)) clearDropTarget();
});

pageList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-direction]');
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  const row = button.closest('li');
  if (button.dataset.direction === 'up') row.previousElementSibling.before(row);
  else row.nextElementSibling.after(row);
  button.focus();
  syncOrder(row);
});

syncOrder();
