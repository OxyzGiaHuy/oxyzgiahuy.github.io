// Homepage sidebar (index.html, display.yml homepage.sidebar_sticky): keep the left column in view.
// If the column is taller than the window, it scrolls with the page until its bottom shows, then stays.
(function () {
    var aside = document.querySelector('.home-aside[data-sticky="true"]');
    if (!aside || !window.matchMedia) return;
    var wide = window.matchMedia('(min-width: 992px)');

    function update() {
        if (!wide.matches) {
            aside.classList.remove('is-sticky');
            return;
        }
        aside.style.setProperty('--home-aside-h', aside.offsetHeight + 'px');
        aside.classList.add('is-sticky');
    }

    update();
    window.addEventListener('load', update);
    window.addEventListener('resize', update);
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(aside);
})();
