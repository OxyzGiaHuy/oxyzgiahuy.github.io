// News filters on the homepage (_includes/widgets/news_card.html): "recent" shows the newest
// items, "all" shows everything, and a category shows only that kind of news.
document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.news-widget').forEach(function (widget) {
        var buttons = widget.querySelectorAll('[data-news-filter]');
        var items = widget.querySelectorAll('[data-news-category]');
        var recent = parseInt(widget.querySelector('[data-news-recent]').dataset.newsRecent, 10);
        buttons.forEach(function (button) {
            button.addEventListener('click', function () {
                var filter = button.dataset.newsFilter;
                buttons.forEach(function (other) {
                    other.setAttribute('aria-pressed', String(other === button));
                });
                items.forEach(function (item, index) {
                    item.hidden = !(filter === 'all' ||
                        (filter === 'recent' && index < recent) ||
                        item.dataset.newsCategory === filter);
                });
                // hide a year whose items are all filtered out
                widget.querySelectorAll('.news-year-group').forEach(function (group) {
                    group.hidden = !Array.prototype.some.call(group.querySelectorAll('[data-news-category]'), function (item) {
                        return !item.hidden;
                    });
                });
            });
        });
    });
});
