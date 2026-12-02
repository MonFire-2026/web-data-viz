/*
 * Dashboard de disco do MonFire (dashboardFelipe.html).
 *
 * Dados vêm de GET /dashboardFelipe/disco/:idMaquina?idEmpresa=&periodo=24h|7d|30d
 * Servidores ativos vêm de GET /dashboardFelipe/maquinas/:idEmpresa
 * Códigos de métrica esperados (tipo_componente.codigo):
 *   DISCO_USO (%), DISCO_TOTAL / DISCO_DISPONIVEL / DISCO_EM_USO (GB)  -> já coletados hoje
 *   DISCO_LEITURA / DISCO_ESCRITA (MB/s), DISCO_LATENCIA (ms)
 * Quando uma métrica não existe, o card/gráfico correspondente mostra "sem coleta".
 *
 * Parâmetros de URL: ?maquina=ID&periodo=7d  (links do Slack abrem já filtrados)
 */
(function () {
    'use strict';

    var COR = { azul: '#1a2438', vermelho: '#d62222', ambar: '#e0a100', verde: '#1b7a43' };
    var HORA = 3600 * 1000;
    var INTERVALO_ATUALIZACAO_MS = 15000;

    // Regras de status (ajuste aqui se a equipe definir outros limites)
    var LIMITES = {
        usoAtencao: 75, usoCritico: 90,          // sobrescritos pelos limites da máquina no banco
        latenciaAtencao: 20, latenciaCritico: 50 // ms
    };
    var PERIODOS = {
        '24h': 'Últimas 24 horas',
        '7d': 'Últimos 7 dias',
        '30d': 'Últimos 30 dias'
    };

    var params = new URLSearchParams(window.location.search);
    var ID_EMPRESA = Number(sessionStorage.ID_EMPRESA);

    var estado = {
        maquina: null,
        periodo: PERIODOS[params.get('periodo')] ? params.get('periodo') : '24h',
        versao: 0,
        timer: null,
        chaveGrafico: '',
        graficoUso: null,
        graficoRW: null
    };

    var $ = function (id) { return document.getElementById(id); };

    // ---------- formatação ----------
    function numero(valor, casas) {
        return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas }).format(valor);
    }

    function armazenamento(gb) {
        if (!Number.isFinite(gb)) return '—';
        return gb >= 1024 ? numero(gb / 1024, 2) + ' TB' : numero(gb, 1) + ' GB';
    }

    function doisDigitos(n) { return String(n).padStart(2, '0'); }

    function dataHora(ms) {
        var d = new Date(ms);
        return doisDigitos(d.getDate()) + '/' + doisDigitos(d.getMonth() + 1) + ' '
            + doisDigitos(d.getHours()) + ':' + doisDigitos(d.getMinutes());
    }

    // ---------- dados ----------
    function pontos(lista) {
        return (lista || []).map(function (p) {
            return { x: new Date(p.momento).getTime(), y: Number(p.valor) };
        }).filter(function (p) {
            return Number.isFinite(p.x) && Number.isFinite(p.y);
        });
    }

    function ultimo(dados, codigo) {
        var item = dados.ultimas && dados.ultimas[codigo];
        if (!item) return null;
        var valor = Number(item.valor);
        return Number.isFinite(valor) ? valor : null;
    }

    function media(lista) {
        if (lista.length == 0) return null;
        return lista.reduce(function (soma, p) { return soma + p.y; }, 0) / lista.length;
    }

    function statusPorLimites(valor, atencao, critico) {
        if (valor >= critico) return 'critico';
        if (valor >= atencao) return 'atencao';
        return 'ok';
    }

    // ---------- cards ----------
    function definirStatus(idCard, status) {
        var card = $(idCard);
        card.classList.remove('status-ok', 'status-atencao', 'status-critico', 'status-neutro');
        card.classList.add('status-' + status);
    }

    function atualizarCards(ctx) {
        // Uso
        if (ctx.uso != null) {
            $('kpiUso').textContent = numero(ctx.uso, 1) + '%';
            $('kpiUsoDetalhe').textContent = 'Atenção a partir de ' + numero(ctx.limAtencao, 0) + '%';
            definirStatus('cardUso', ctx.statusUso);
        } else {
            $('kpiUso').textContent = '—';
            $('kpiUsoDetalhe').textContent = 'Sem capturas';
            definirStatus('cardUso', 'neutro');
        }

        // Taxa de transferência atual (leitura + escrita)
        if (ctx.transferencia != null) {
            $('kpiTransferencia').textContent = numero(ctx.transferencia, 2) + ' MB/s';
            var leitura = ctx.leitura == null ? '—' : numero(ctx.leitura, 2);
            var escrita = ctx.escrita == null ? '—' : numero(ctx.escrita, 2);
            $('kpiTransferenciaDetalhe').textContent = 'Leitura ' + leitura
                + ' · escrita ' + escrita + ' MB/s';
        } else {
            $('kpiTransferencia').textContent = '—';
            $('kpiTransferenciaDetalhe').textContent = 'Sem capturas de leitura e escrita';
        }

        // Latência
        if (ctx.latencia != null) {
            $('kpiLatencia').textContent = numero(ctx.latencia, 1) + ' ms';
            $('kpiLatenciaDetalhe').textContent = 'Média no período';
            definirStatus('cardLatencia', statusPorLimites(ctx.latencia, LIMITES.latenciaAtencao, LIMITES.latenciaCritico));
        } else {
            $('kpiLatencia').textContent = '—';
            $('kpiLatenciaDetalhe').textContent = 'Sem coleta neste servidor';
            definirStatus('cardLatencia', 'neutro');
        }

    }

    function atualizarResumo(dados, ctx) {
        var total = ultimo(dados, 'DISCO_TOTAL');
        var usado = ultimo(dados, 'DISCO_EM_USO');
        var livre = ultimo(dados, 'DISCO_DISPONIVEL');

        if (total != null && ctx.uso != null) {
            if (usado == null) usado = total * ctx.uso / 100;
            if (livre == null) livre = total - usado;
        }

        $('valUtilizado').textContent = armazenamento(usado);
        $('valLivre').textContent = armazenamento(livre);
        $('valTotal').textContent = armazenamento(total);

        var barra = $('barraArmazenamento');
        if (ctx.uso != null) {
            var pct = Math.min(100, Math.max(0, ctx.uso));
            $('barraPreenchimento').style.width = pct + '%';
            $('armazenamentoPercentual').textContent = numero(ctx.uso, 0) + '%';
            barra.dataset.status = ctx.statusUso;
            barra.setAttribute('aria-valuenow', String(Math.round(pct)));
        } else {
            $('barraPreenchimento').style.width = '0';
            $('armazenamentoPercentual').textContent = '—';
            barra.dataset.status = 'neutro';
            barra.removeAttribute('aria-valuenow');
        }
    }

    // ---------- gráficos ----------
    function gerarTicks(min, max) {
        var passosHoras = [1, 2, 3, 6, 12, 24, 48, 120, 168, 336];
        var span = max - min;
        var passo = passosHoras[passosHoras.length - 1];
        for (var i = 0; i < passosHoras.length; i++) {
            if (span / (passosHoras[i] * HORA) <= 8) { passo = passosHoras[i]; break; }
        }

        var ticks = [];
        var d = new Date(min);
        if (passo >= 24) {
            d.setHours(0, 0, 0, 0);
            while (d.getTime() < min) d.setDate(d.getDate() + 1);
            while (d.getTime() <= max) {
                ticks.push(d.getTime());
                d.setDate(d.getDate() + passo / 24);
            }
        } else {
            d.setMinutes(0, 0, 0);
            while (d.getTime() < min || d.getHours() % passo !== 0) d = new Date(d.getTime() + HORA);
            for (var t = d.getTime(); t <= max; t += passo * HORA) ticks.push(t);
        }
        return ticks;
    }

    function marcadoresCaptura(lista, limite) {
        var horarios = Array.from(new Set(lista.map(function (ponto) { return ponto.x; })))
            .sort(function (a, b) { return a - b; });
        var intervalo = horarios.length > 1 ? horarios[horarios.length - 1] - horarios[0] : 0;
        limite = limite || (intervalo <= 2 * 60 * 1000 ? 9
            : (intervalo <= 10 * 60 * 1000 ? 13 : 7));
        if (horarios.length <= limite) return horarios;

        var selecionados = [];
        for (var i = 0; i < limite; i++) {
            selecionados.push(horarios[Math.round(i * (horarios.length - 1) / (limite - 1))]);
        }
        return selecionados;
    }

    function eixoX(min, max, horariosCaptura) {
        var curto = (max - min) <= 36 * HORA;
        return {
            type: 'linear',
            min: min,
            max: max,
            grid: { display: false },
            afterBuildTicks: function (escala) {
                var marcadores = horariosCaptura && horariosCaptura.length
                    ? horariosCaptura : gerarTicks(escala.min, escala.max);
                escala.ticks = marcadores.map(function (v) { return { value: v }; });
            },
            ticks: {
                maxRotation: 0,
                callback: function (valor) {
                    var d = new Date(valor);
                    return curto
                        ? doisDigitos(d.getHours()) + ':' + doisDigitos(d.getMinutes())
                            + ':' + doisDigitos(d.getSeconds())
                        : [doisDigitos(d.getDate()) + '/' + doisDigitos(d.getMonth() + 1),
                            doisDigitos(d.getHours()) + ':' + doisDigitos(d.getMinutes())
                                + ':' + doisDigitos(d.getSeconds())];
                }
            }
        };
    }

    // Escreve "Atenção 75%" / "Crítico 90%" sobre as linhas de limite
    var pluginRotulosLimite = {
        id: 'rotulosLimite',
        afterDatasetsDraw: function (grafico) {
            var ctx = grafico.ctx;
            var area = grafico.chartArea;
            ctx.save();
            ctx.font = '700 11px "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            grafico.data.datasets.forEach(function (ds) {
                if (!ds.rotulo) return;
                ctx.fillStyle = ds.borderColor;
                ctx.fillText(ds.rotulo, area.right - 4, grafico.scales.y.getPixelForValue(ds.data[0].y) - 4);
            });
            ctx.restore();
        }
    };

    function configuracaoBase(animar) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            parsing: false,
            animation: animar ? { duration: 500 } : false,
            interaction: { mode: 'nearest', axis: 'x', intersect: false }
        };
    }

    function plotarUso(serie, ctx, animar) {
        var vazio = $('vazioUso');
        vazio.hidden = serie.length > 0;
        if (estado.graficoUso) { estado.graficoUso.destroy(); estado.graficoUso = null; }
        if (serie.length == 0) return;

        var ultimoX = serie[serie.length - 1].x;
        var primeiroX = serie[0].x;
        var intervaloSerie = ultimoX - primeiroX;
        var margemDireita = intervaloSerie > 0
            ? Math.max(intervaloSerie * 0.04, 1000)
            : 60 * 1000;
        var xMax = ultimoX + margemDireita;

        function linhaLimite(valor, cor, rotulo) {
            return {
                label: rotulo, rotulo: rotulo, data: [{ x: primeiroX, y: valor }, { x: xMax, y: valor }],
                borderColor: cor, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, fill: false
            };
        }

        estado.graficoUso = new Chart($('graficoUso'), {
            type: 'line',
            plugins: [pluginRotulosLimite],
            data: {
                datasets: [
                    {
                        label: 'Uso atual', data: serie, borderColor: COR.vermelho,
                        backgroundColor: 'rgba(214, 34, 34, 0.12)', fill: 'origin',
                        borderWidth: 2, tension: 0.3, pointRadius: serie.length === 1 ? 3 : 0,
                        pointHoverRadius: 4, pointStyle: 'line'
                    },
                    linhaLimite(ctx.limAtencao, COR.ambar, 'Atenção ' + numero(ctx.limAtencao, 0) + '%'),
                    linhaLimite(ctx.limCritico, COR.vermelho, 'Crítico ' + numero(ctx.limCritico, 0) + '%')
                ]
            },
            options: Object.assign(configuracaoBase(animar), {
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            usePointStyle: true, padding: 20,
                            filter: function (item, dados) { return !dados.datasets[item.datasetIndex].rotulo; }
                        }
                    },
                    tooltip: {
                        filter: function (item) { return !item.dataset.rotulo; },
                        callbacks: {
                            title: function (itens) { return itens.length ? dataHora(itens[0].parsed.x) : ''; },
                            label: function (item) { return item.dataset.label + ': ' + numero(item.parsed.y, 1) + '%'; }
                        }
                    }
                },
                scales: {
                    x: eixoX(primeiroX, xMax, marcadoresCaptura(serie)),
                    y: {
                        min: 0, max: 100,
                        grid: { color: '#e2e5ea' },
                        ticks: { callback: function (v) { return v + '%'; } }
                    }
                }
            })
        });
    }

    function plotarLeituraEscrita(leitura, escrita, animar) {
        var temDados = leitura.length > 0 || escrita.length > 0;
        $('vazioRW').hidden = temDados;
        if (estado.graficoRW) { estado.graficoRW.destroy(); estado.graficoRW = null; }
        if (!temDados) return;

        var todos = leitura.concat(escrita);
        var min = Math.min.apply(null, todos.map(function (p) { return p.x; }));
        var max = Math.max.apply(null, todos.map(function (p) { return p.x; }));
        var intervaloSerie = max - min;
        var margemDireita = intervaloSerie > 0
            ? Math.max(intervaloSerie * 0.04, 1000)
            : 60 * 1000;
        var xMax = max + margemDireita;

        function conjunto(rotulo, dados, cor, preenchimento) {
            return {
                label: rotulo, data: dados, borderColor: cor, backgroundColor: preenchimento,
                fill: preenchimento ? 'origin' : false, borderWidth: 2, tension: 0.3,
                pointRadius: dados.length === 1 ? 3 : 0, pointHoverRadius: 4, pointStyle: 'line'
            };
        }

        estado.graficoRW = new Chart($('graficoRW'), {
            type: 'line',
            data: {
                datasets: [
                    conjunto('Leitura', leitura, COR.vermelho, 'rgba(214, 34, 34, 0.08)'),
                    conjunto('Escrita', escrita, COR.azul, null)
                ]
            },
            options: Object.assign(configuracaoBase(animar), {
                plugins: {
                    legend: { position: 'bottom', labels: { usePointStyle: true, padding: 20 } },
                    tooltip: {
                        callbacks: {
                            title: function (itens) { return itens.length ? dataHora(itens[0].parsed.x) : ''; },
                            label: function (item) { return item.dataset.label + ': ' + numero(item.parsed.y, 1) + ' MB/s'; }
                        }
                    }
                },
                scales: {
                    x: eixoX(min, xMax, marcadoresCaptura(todos)),
                    y: {
                        beginAtZero: true,
                        grid: { color: '#e2e5ea' },
                        title: { display: true, text: 'MB/s' }
                    }
                }
            })
        });
    }

    // ---------- renderização ----------
    function renderizar(dados) {
        var serieUso = pontos(dados.series && dados.series.DISCO_USO);
        var serieLatencia = pontos(dados.series && dados.series.DISCO_LATENCIA);
        var limites = dados.limites || {};

        var limAtencao = Number.isFinite(Number(limites.usoAtencao)) && limites.usoAtencao != null
            ? Number(limites.usoAtencao) : LIMITES.usoAtencao;
        var limCritico = Number.isFinite(Number(limites.usoCritico)) && limites.usoCritico != null
            ? Number(limites.usoCritico) : LIMITES.usoCritico;

        var uso = ultimo(dados, 'DISCO_USO');
        if (uso == null && serieUso.length) uso = serieUso[serieUso.length - 1].y;
        var leituraAtual = ultimo(dados, 'DISCO_LEITURA');
        var escritaAtual = ultimo(dados, 'DISCO_ESCRITA');
        var transferencia = leituraAtual == null && escritaAtual == null
            ? null : (leituraAtual || 0) + (escritaAtual || 0);

        var latencia = media(serieLatencia);
        if (latencia == null) latencia = ultimo(dados, 'DISCO_LATENCIA');

        var ctx = {
            uso: uso,
            limAtencao: limAtencao,
            limCritico: limCritico,
            statusUso: uso != null ? statusPorLimites(uso, limAtencao, limCritico) : 'neutro',
            leitura: leituraAtual,
            escrita: escritaAtual,
            transferencia: transferencia,
            latencia: latencia
        };

        var chave = estado.maquina + '|' + estado.periodo;
        var animar = chave !== estado.chaveGrafico;
        estado.chaveGrafico = chave;

        $('periodoUso').textContent = PERIODOS[estado.periodo];
        atualizarCards(ctx);
        atualizarResumo(dados, ctx);
        plotarUso(serieUso, ctx, animar);
        plotarLeituraEscrita(
            pontos(dados.series && dados.series.DISCO_LEITURA),
            pontos(dados.series && dados.series.DISCO_ESCRITA),
            animar
        );

    }

    // ---------- carregamento ----------
    function mensagem(texto) { $('statusDisco').textContent = texto || ''; }

    async function buscarDados(versao) {
        var url = '/dashboardFelipe/disco/' + encodeURIComponent(estado.maquina)
            + '?idEmpresa=' + ID_EMPRESA + '&periodo=' + estado.periodo;
        var resposta = await fetch(url, { cache: 'no-store' });
        if (!resposta.ok) throw new Error(await resposta.text());
        var dados = await resposta.json();
        if (versao != estado.versao) return;

        renderizar(dados);
        mensagem('');
    }

    function carregar() {
        clearTimeout(estado.timer);
        var versao = ++estado.versao;

        buscarDados(versao).catch(function (erro) {
            if (versao != estado.versao) return;
            mensagem(erro.message || 'Não foi possível carregar os dados do disco.');
        }).then(function () {
            if (versao == estado.versao) {
                estado.timer = setTimeout(carregar, INTERVALO_ATUALIZACAO_MS);
            }
        });
    }

    async function enviarRelatorioSlack() {
        var botao = $('btnRelatorioSlack');
        var status = $('statusRelatorio');
        botao.disabled = true;
        status.textContent = 'Gerando e enviando relatório…';

        try {
            var url = '/dashboardFelipe/disco/' + encodeURIComponent(estado.maquina)
                + '/relatorio?idEmpresa=' + ID_EMPRESA + '&periodo=' + estado.periodo;
            var resposta = await fetch(url, { method: 'POST' });
            var resultado = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) {
                throw new Error(resultado.mensagem || 'Não foi possível enviar o relatório.');
            }
            status.textContent = resultado.mensagem || 'Relatório enviado ao Slack.';
        } catch (erro) {
            status.textContent = erro.message || 'Falha ao enviar o relatório ao Slack.';
        } finally {
            botao.disabled = estado.maquina == null;
        }
    }

    function sincronizarUrl() {
        var p = new URLSearchParams();
        if (estado.maquina != null) p.set('maquina', estado.maquina);
        p.set('periodo', estado.periodo);
        history.replaceState(null, '', '?' + p.toString());
    }

    function marcarPeriodo() {
        document.querySelectorAll('[data-periodo]').forEach(function (botao) {
            var ativo = botao.dataset.periodo == estado.periodo;
            botao.classList.toggle('ativo', ativo);
            botao.setAttribute('aria-pressed', String(ativo));
        });
    }

    async function carregarMaquinas() {
        var seletor = $('selServidor');

        if (!Number.isInteger(ID_EMPRESA) || ID_EMPRESA <= 0) {
            throw new Error('Não foi possível identificar a empresa do usuário.');
        }
        var resposta = await fetch('/dashboardFelipe/maquinas/' + ID_EMPRESA, { cache: 'no-store' });
        if (!resposta.ok) throw new Error(await resposta.text());
        var maquinas = await resposta.json();

        seletor.innerHTML = '';
        if (maquinas.length == 0) {
            seletor.innerHTML = '<option>Nenhum servidor ativo</option>';
            throw new Error('Não há servidores ativos para exibir.');
        }

        maquinas.forEach(function (m) {
            var opcao = document.createElement('option');
            opcao.value = m.id;
            opcao.textContent = m.nome;
            seletor.appendChild(opcao);
        });

        var pedida = params.get('maquina');
        var existe = maquinas.some(function (m) { return String(m.id) == pedida; });
        estado.maquina = existe ? pedida : String(maquinas[0].id);
        seletor.value = estado.maquina;
        seletor.disabled = false;
        $('btnRelatorioSlack').disabled = false;
    }

    async function iniciar() {
        if (typeof Chart != 'undefined') {
            Chart.defaults.font.family = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
            Chart.defaults.color = '#5a6b85';
        }

        marcarPeriodo();
        document.querySelectorAll('[data-periodo]').forEach(function (botao) {
            botao.addEventListener('click', function () {
                estado.periodo = botao.dataset.periodo;
                marcarPeriodo();
                sincronizarUrl();
                if (estado.maquina != null) carregar();
            });
        });
        $('selServidor').addEventListener('change', function (evento) {
            estado.maquina = evento.target.value;
            sincronizarUrl();
            carregar();
        });
        $('btnRelatorioSlack').addEventListener('click', enviarRelatorioSlack);

        try {
            await carregarMaquinas();
            sincronizarUrl();
            carregar();
        } catch (erro) {
            mensagem(erro.message || 'Não foi possível iniciar a página.');
        }
    }

    document.addEventListener('DOMContentLoaded', iniciar);
})();
