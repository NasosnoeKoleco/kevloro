/*!
 * Kevloro — рекламные места.
 *
 * Механика:
 *   1. Пока слот не доскроллен, он скрыт и ничего не грузит.
 *   2. При подходе к экрану слот показывается (у контейнера появляется реальная
 *      высота — иначе сеть не отдаёт креатив), создаётся <ins class="mrg-tag">,
 *      один раз подключается загрузчик и ставится задание в MRGtag.
 *   3. Если креатив не пришёл, через 12 секунд слот сворачивается, но наблюдение
 *      продолжается: сеть может ответить позже, и тогда блок появится сам.
 */
(function () {
    'use strict';

    var CONFIG = window.KEVLORO_ADS_CONFIG || { enabled: false };
    var slots = document.querySelectorAll('.ad-slot');

    // Режимы для проверки на боевых блоках:
    //   ?ads=debug — показать все места сразу, писать статусы в консоль, не скрывать пустые
    //   ?ads=off   — полностью выключить рекламу (для скриншотов и замеров)
    var QUERY = window.location.search || '';
    var DEBUG = /[?&]ads=debug(&|$)/.test(QUERY);
    var DISABLED = /[?&]ads=off(&|$)/.test(QUERY);

    if (!slots.length || !CONFIG.enabled || DISABLED) {
        return;
    }

    if (DEBUG) {
        document.documentElement.setAttribute('data-ads-debug', '1');
        console.info('[ads] отладка включена, слотов:', slots.length);
    }

    function log(level, message, data) {
        if (!DEBUG) {
            return;
        }
        (console[level] || console.log)('[ads] ' + message, data || '');
    }

    // Сеть может отвечать медленно на первом показе: не сворачиваем раньше 12 с
    var FILL_TIMEOUT = 12000;
    var GIVE_UP = 60000;

    function slotConfig(name) {
        var map = CONFIG.slots || {};
        var value = map[name];
        if (!value) {
            return null;
        }
        return typeof value === 'string' ? { id: value } : value;
    }

    function ensureLoader() {
        if (!CONFIG.loader || document.querySelector('script[data-ad-loader]')) {
            return;
        }
        var script = document.createElement('script');
        script.async = true;
        script.src = CONFIG.loader;
        script.setAttribute('data-ad-loader', '1');
        document.head.appendChild(script);
    }

    function renderNetwork(container, config) {
        var size = String(config.format || '300x250').split('x');
        var width = parseInt(size[0], 10) || 300;
        var height = parseInt(size[1], 10) || 250;

        var tag = document.createElement('ins');
        tag.className = 'mrg-tag';
        tag.style.display = 'inline-block';
        tag.style.width = width + 'px';
        tag.style.height = height + 'px';
        tag.setAttribute('data-ad-client', 'ad-' + config.id);
        tag.setAttribute('data-ad-slot', String(config.id));
        container.appendChild(tag);

        ensureLoader();
        (window.MRGtag = window.MRGtag || []).push({});

        return tag;
    }

    // Сеть может вернуть пустой <ins> без креатива. Считаем блок заполненным,
    // только если внутри появился видимый iframe или контейнер нормального размера.
    function isFilled(tag) {
        if (!tag) {
            return false;
        }
        var frame = tag.querySelector('iframe');
        if (frame && frame.offsetHeight > 50) {
            return true;
        }
        for (var i = 0; i < tag.children.length; i++) {
            var child = tag.children[i];
            if (child.offsetHeight > 50 || child.offsetWidth > 100) {
                return true;
            }
        }
        return false;
    }

    function watchFill(slot, tag) {
        var revealed = false;
        var collapsed = false;
        var attempt = 0;
        var MAX_ATTEMPTS = 3;

        function reveal() {
            if (revealed) {
                return;
            }
            revealed = true;
            slot.hidden = false;
            slot.setAttribute('data-ad-filled', '1');
            log('info', 'креатив показан: ' + slot.getAttribute('data-ad'), {
                width: tag.offsetWidth,
                height: tag.offsetHeight
            });
        }

        function retry() {
            // Пустой ответ сети — не приговор: следующий запрос часто отдаёт креатив
            if (isFilled(tag) || revealed || attempt >= MAX_ATTEMPTS) {
                return;
            }
            attempt += 1;
            var inner = slot.querySelector('.ad-slot-inner');
            var config = slotConfig(slot.getAttribute('data-ad'));
            if (!inner || !config || !config.id) {
                return;
            }
            if (tag.parentNode) {
                tag.parentNode.removeChild(tag);
            }
            tag = renderNetwork(inner, config);
        }

        if (isFilled(tag)) {
            reveal();
            return;
        }

        var observer = new MutationObserver(function () {
            if (isFilled(tag)) {
                observer.disconnect();
                reveal();
            }
        });
        observer.observe(tag, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'width', 'height'] });

        window.setTimeout(retry, 4000);
        window.setTimeout(retry, 9000);

        // Сворачиваем пустое место, но продолжаем ждать креатив в фоне
        window.setTimeout(function () {
            if (isFilled(tag)) {
                reveal();
                return;
            }
            collapsed = true;
            if (!DEBUG) {
                slot.hidden = true;
            }
            log('warn', 'пустой ответ сети: ' + slot.getAttribute('data-ad'));
        }, FILL_TIMEOUT);

        // Совсем сдаёмся через минуту
        window.setTimeout(function () {
            observer.disconnect();
            if (!revealed && !collapsed) {
                slot.hidden = true;
            }
            if (!revealed) {
                slot.removeAttribute('data-active');
            }
        }, GIVE_UP);
    }

    function activate(slot) {
        if (slot.getAttribute('data-active') === '1') {
            return;
        }

        var inner = slot.querySelector('.ad-slot-inner');
        if (!inner) {
            return;
        }

        var name = slot.getAttribute('data-ad');
        var config = slotConfig(name);
        var hasCustomRenderer = typeof window.KevloroAdsRender === 'function';
        var hasCode = Boolean(config && typeof config.code === 'string' && config.code.trim());

        if (!hasCustomRenderer && !hasCode && !(config && config.id)) {
            return;
        }

        slot.setAttribute('data-active', '1');
        // Показываем слот до вставки тега: у скрытого контейнера нулевой размер,
        // и сеть не считает его валидным местом показа.
        slot.hidden = false;

        var placeholder = slot.querySelector('.ad-placeholder');
        if (placeholder) {
            placeholder.remove();
        }

        try {
            if (hasCustomRenderer) {
                window.KevloroAdsRender(slot, inner, CONFIG, config);
                return;
            }

            if (hasCode) {
                inner.insertAdjacentHTML('beforeend', config.code);
                return;
            }

            var tag = renderNetwork(inner, config);
            watchFill(slot, tag);
        } catch (error) {
            slot.hidden = true;
        }
    }

    window.KevloroAds = {
        config: CONFIG,
        mount: function () {
            slots.forEach(activate);
        }
    };

    if (DEBUG || !('IntersectionObserver' in window)) {
        slots.forEach(activate);
        return;
    }

    // Слот скрыт через [hidden], поэтому наблюдаем невидимый маркер перед ним:
    // у скрытого элемента нет площади и он никогда не «пересекается».
    var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting) {
                observer.unobserve(entry.target);
                activate(entry.target.__adSlot);
            }
        });
    }, { rootMargin: '400px 0px' });

    slots.forEach(function (slot) {
        var sentinel = document.createElement('span');
        sentinel.className = 'ad-sentinel';
        sentinel.setAttribute('aria-hidden', 'true');
        sentinel.__adSlot = slot;
        slot.parentNode.insertBefore(sentinel, slot);
        observer.observe(sentinel);
    });
})();
