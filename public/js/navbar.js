function fecharMenu() {
    const menu = document.getElementById("menuLinksHeader");
    const botao = document.querySelector(".botaoMenu");

    if (!menu || !botao) {
        return;
    }

    menu.classList.remove("menu-aberto");
    botao.setAttribute("aria-expanded", "false");
    botao.setAttribute("aria-label", "Abrir menu de navegação");
}

function mostrarMenu() {
    const menu = document.getElementById("menuLinksHeader");
    const botao = document.querySelector(".botaoMenu");

    if (!menu || !botao) {
        return;
    }

    const menuAberto = menu.classList.toggle("menu-aberto");
    botao.setAttribute("aria-expanded", String(menuAberto));
    botao.setAttribute("aria-label", menuAberto ? "Fechar menu de navegação" : "Abrir menu de navegação");
}

document.addEventListener("click", (event) => {
    const menu = document.getElementById("menuLinksHeader");
    const botao = document.querySelector(".botaoMenu");

    if (!menu || !botao || !menu.classList.contains("menu-aberto")) {
        return;
    }

    if (!menu.contains(event.target) && !botao.contains(event.target)) {
        fecharMenu();
    }
});

document.querySelectorAll("#menuLinksHeader a").forEach((link) => {
    link.addEventListener("click", fecharMenu);
});

window.addEventListener("resize", () => {
    if (window.innerWidth > 991) {
        fecharMenu();
    }
});