document.addEventListener('DOMContentLoaded', function() {
    const content = document.getElementById('content');

    loadContent('manageUsers');

    function loadContent(page) {
        fetch(`${config.frontend_url}/${page}`)
            .then(response => {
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
                    if (page === 'manageUsers') {
                        loadScript('/static/js/dashboard/admin dashboard/manage-users.js');
                    }else if(page === 'manageCommunity'){
                        loadScript('/static/js/dashboard/admin dashboard/manage-community.js');
                    }else if(page === 'feedbacks'){
                        loadScript('/static/js/dashboard/admin dashboard/feedbacks.js');
                    }else if(page === 'manageBannedUsers'){
                        loadScript('/static/js/dashboard/admin dashboard/manage-banned-users.js');
                    }
                } 
            })
            .catch(error => {
                content.innerHTML = `<p>Error loading page: ${error.message}</p>`;
            });
    }

    function loadScript(url) {
        const script = document.createElement('script');
        script.src = url;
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


