document.addEventListener('DOMContentLoaded', function() {
    const content = document.getElementById('content');

    loadContent('history');

    function loadContent(page) {
        fetch(`${config.frontend_url}/${page}`, { cache: 'no-store', credentials: 'same-origin' })
            .then(response => {
                if (!response.ok) throw new Error(`Could not load ${page} (HTTP ${response.status})`);
                if (response.status === 401) {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                    return;
                }
                return response.text();
            })
            .then(html => {
                if (html) {
                    content.innerHTML = html;
                    
                    if (page === 'history') {
                        loadScript('/static/js/dashboard/history.js');
                    }else if(page=== 'profile'){
                        loadScript('/static/js/dashboard/profile.js');
                    }else if(page=== 'chat-ai'){
                        loadScript('/static/js/dashboard/chat-ai.js');
                    }else if(page=== 'community-share'){
                        loadScript('/static/js/dashboard/community-share.js');
                    } else if (page === 'account-settings') {
                        loadScript('/static/js/dashboard/account-settings.js');
                    }else if (page === 'news') {
                        loadScript('/static/js/dashboard/news.js');
                    }else if (page === 'inbox') {
                        loadScript('/static/js/dashboard/inbox.js');
                    }
                } 
            })
            .catch(error => {
                content.innerHTML = `<p>Error loading page: ${error.message}</p>`;
            });
    }

    function loadScript(url) {
        // Prevent duplicate handlers when a user switches between dashboard tabs.
        document.querySelectorAll(`script[data-dashboard-script="${url}"]`).forEach(el => el.remove());
        const script = document.createElement('script');
        script.src = `${url}?v=20261014-fix1`;
        script.dataset.dashboardScript = url;
        script.onerror = () => console.error(`Failed to load dashboard script: ${url}`);
        document.body.appendChild(script);
    }

    document.querySelectorAll('#sidebar .nav-link').forEach(link => {
        link.addEventListener('click', function(event) {
            event.preventDefault();
            document.querySelectorAll('#sidebar .nav-link').forEach(item => item.classList.remove('active'));
            this.classList.add('active');
            const target = this.getAttribute('data-target');
            loadContent(target);
        });
    });

    document.getElementById("sidebarToggle").addEventListener("click", function () {
        var sidebar = document.getElementById("sidebar");
        sidebar.classList.toggle("active");
        var body = document.body;
    
        if (sidebar.classList.contains("active")) {
            this.innerHTML = '<i class="fas fa-chevron-left"></i>';  
            body.classList.add("no-scroll");  
        } else {
            this.innerHTML = '<i class="fas fa-chevron-right"></i>'; 
            body.classList.remove("no-scroll"); 
        }
    });
    
    document.querySelectorAll('#sidebar .nav-link').forEach(function(link) {
        link.addEventListener('click', function() {
            var sidebar = document.getElementById("sidebar");
            sidebar.classList.remove("active");
            document.getElementById("sidebarToggle").innerHTML = '<i class="fas fa-chevron-right"></i>';  
            document.body.classList.remove("no-scroll");  
        });
    });    
    
});


