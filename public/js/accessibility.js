(() => {
    const root = document.documentElement
    const controls = document.getElementById('text-size-controls')
    const announcement = document.getElementById('text-size-announcement')
  
    if (!controls || !announcement) return
  
    const sizes = [80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200]
    const storageKey = 'digital-journal-text-size'
  
    let currentSize = 100
  
    try {
      const savedSize = Number(window.localStorage.getItem(storageKey))
      if (sizes.includes(savedSize)) currentSize = savedSize
    } catch {
      // text-size controls still work if browser storage is unavailable
    }
  
    const decreaseButton = controls.querySelector('[data-size-change="-10"]')
    const increaseButton = controls.querySelector('[data-size-change="10"]')
    const resetButton = controls.querySelector('[data-size-reset]')
  
    const applySize = (announce = false) => {
      root.style.fontSize = `${currentSize}%`
      decreaseButton.disabled = currentSize === sizes[0]
      increaseButton.disabled = currentSize === sizes[sizes.length - 1]
  
      if (announce) announcement.textContent = `Text size set to ${currentSize} percent.`
  
      try {
        window.localStorage.setItem(storageKey, String(currentSize))
      } catch {
        // current page's text size remains adjustable without storage
      }
    };
  
    decreaseButton.addEventListener('click', () => {
      currentSize = Math.max(sizes[0], currentSize - 10)
      applySize(true)
    });
  
    increaseButton.addEventListener('click', () => {
      currentSize = Math.min(sizes[sizes.length - 1], currentSize + 10)
      applySize(true)
    });
  
    resetButton.addEventListener('click', () => {
      currentSize = 100
      applySize(true)
    });
  
    applySize()
    controls.hidden = false
  })();