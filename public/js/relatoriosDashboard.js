document.addEventListener('DOMContentLoaded', function () {
    const botao = document.querySelector('[data-relatorio-dashboard]');
    if (!botao) return;

    botao.addEventListener('click', async function () {
        const idEmpresa = Number(sessionStorage.getItem('ID_EMPRESA'));
        if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
            window.alert('Não foi possível identificar a empresa para gerar o relatório.');
            return;
        }

        const tipo = botao.dataset.relatorioDashboard;
        const sufixo = tipo === 'geral' ? 'Dashboard' : 'Gerencial';
        const corpo = {
            idMaquina: document.getElementById(`filtroMaquina${sufixo}`).value,
            codigo: document.getElementById(`filtro${tipo === 'geral' ? 'ComponenteDashboard' : 'MetricaGerencial'}`).value,
            dias: document.getElementById(`filtroPeriodo${sufixo}`).value
        };
        botao.disabled = true;
        try {
            const resposta = await fetch(`/relatorios/dashboard/${tipo}/${idEmpresa}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(corpo)
            });
            const resultado = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) throw new Error(resultado.mensagem || 'Não foi possível enviar o relatório.');
            window.alert(resultado.mensagem || 'Relatório enviado ao Slack.');
        } catch (erro) {
            window.alert(erro.message || 'Falha ao enviar o relatório ao Slack.');
        } finally {
            botao.disabled = false;
        }
    });
});
