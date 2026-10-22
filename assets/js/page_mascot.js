// Cursor-following mascot, a plain-JS port of the page-mascot React component
// (github.com/nilbuild/page-mascot, MIT). Each mascot is two 3x3 sheets: nine head
// directions, and nine reactions shown for a moment when the mascot is clicked.
(function () {
    // Cell order of each sheet, left to right, top to bottom.
    var DIRECTIONS = ['up-left', 'up', 'up-right', 'left', 'center', 'right', 'down-left', 'down', 'down-right'];
    var REACTIONS = ['blink', 'heart', 'sparkle', 'surprised', 'starstruck', 'bashful', 'sleepy', 'dizzy', 'delighted'];
    // Clockwise from the right, matching atan2 with y pointing down.
    var CLOCKWISE = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];
    var SECTOR = Math.PI * 2 / CLOCKWISE.length;
    var HYSTERESIS = 0.12;
    var DEAD_ZONE = 70;

    var PAYOFFS = ['heart', 'sparkle', 'delighted'];
    var BOOP_PAYOFF = 120, BOOP_END = 560, SQUASH_MS = 420;
    var DIZZY_AFTER = 4, DIZZY_WINDOW = 1600, DIZZY_END = 1100;
    var SQUASH = [
        { transform: 'scale(1, 1)', easing: 'ease-in' },
        { transform: 'scale(1.10, 0.86)', offset: 0.18, easing: 'ease-out' },
        { transform: 'scale(0.95, 1.08)', offset: 0.45, easing: 'ease-in-out' },
        { transform: 'scale(1.03, 0.97)', offset: 0.72, easing: 'ease-in-out' },
        { transform: 'scale(1, 1)' }
    ];

    function show(layer, index) {
        // background-size 300% makes each cell a clean 0/50/100% step on both axes.
        layer.style.backgroundPosition = (index % 3) * 50 + '% ' + Math.floor(index / 3) * 50 + '%';
    }

    function wrap(angle) {
        return Math.atan2(Math.sin(angle), Math.cos(angle));
    }

    function setup(button) {
        var squash = button.querySelector('.page-mascot-squash');
        var face = button.querySelector('.page-mascot-directions');
        var react = button.querySelector('.page-mascot-reactions');
        var timers = [];
        var boops = { count: 0, at: 0 };
        var sector = -1;
        var pointer = null;

        function look(direction) {
            show(face, DIRECTIONS.indexOf(direction));
        }

        function setReaction(name) {
            if (name) show(react, REACTIONS.indexOf(name));
            react.style.opacity = name ? 1 : 0;
            face.style.opacity = name ? 0 : 1;
        }

        function aim() {
            if (!pointer) return;
            var box = button.getBoundingClientRect();
            var dx = pointer.x - (box.left + box.width / 2);
            var dy = pointer.y - (box.top + box.height / 2);
            if (Math.hypot(dx, dy) < DEAD_ZONE) {
                sector = -1;
                look('center');
                return;
            }
            // Hold the current sector until the pointer is well past its edge.
            var angle = Math.atan2(dy, dx);
            if (sector !== -1 && Math.abs(wrap(angle - sector * SECTOR)) < SECTOR / 2 + HYSTERESIS) return;
            sector = (Math.round(angle / SECTOR) + CLOCKWISE.length) % CLOCKWISE.length;
            look(CLOCKWISE[sector]);
        }

        // Tracking only makes sense with a mouse; touch screens still get the click reactions.
        if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
            window.addEventListener('pointermove', function (event) {
                pointer = { x: event.clientX, y: event.clientY };
                aim();
            }, { passive: true });
            window.addEventListener('scroll', aim, { passive: true });
        }

        button.addEventListener('click', function () {
            timers.forEach(window.clearTimeout);
            timers = [];
            function later(ms, next) {
                timers.push(window.setTimeout(function () { setReaction(next); }, ms));
            }

            var now = Date.now();
            boops.count = now - boops.at < DIZZY_WINDOW ? boops.count + 1 : 1;
            boops.at = now;
            if (boops.count >= DIZZY_AFTER) {
                boops.count = 0;
                setReaction('dizzy');
                later(DIZZY_END, null);
            } else {
                setReaction('blink');
                later(BOOP_PAYOFF, PAYOFFS[(boops.count - 1) % PAYOFFS.length]);
                later(BOOP_END, null);
            }

            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !squash.animate) return;
            // Per-keyframe easing with the effect itself linear, so the bounce is not front-loaded.
            squash.animate(SQUASH, { duration: SQUASH_MS, easing: 'linear' });
        });

        look('center');
        setReaction(null);
    }

    document.addEventListener('DOMContentLoaded', function () {
        Array.prototype.forEach.call(document.querySelectorAll('.page-mascot'), setup);
    });
})();
