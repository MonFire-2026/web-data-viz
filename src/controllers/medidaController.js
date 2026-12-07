var medidaModel = require("../models/medidaModel");

var CODIGOS_PERMITIDOS = [
    "CPU_USO",
    "RAM_USO",
    "DISCO_USO",
    "REDE_RECEBIDA",
    "REDE_ENVIADA"
];
var CODIGOS_REDE = ["REDE_RECEBIDA", "REDE_ENVIADA"];
var LIMITE_CAPTURAS_COMPONENTE = 240;
var QUANTIDADE_SEMANAS_RESUMO = 8;
var LIMITE_CAPTURAS_RESUMO = 50000;
var INTERVALO_NOVO_INCIDENTE_MS = 15 * 60 * 1000;
var NOMES_COMPONENTES = {
    CPU_USO: "CPU",
    RAM_USO: "RAM",
    DISCO_USO: "Disco",
    REDE_RECEBIDA: "Rede",
    REDE_ENVIADA: "Rede"
};

function classificarCaptura(captura) {
    if (
        captura.valor === null || captura.valor === undefined
        || captura.limiteAtencao === null || captura.limiteAtencao === undefined
        || captura.limiteCritico === null || captura.limiteCritico === undefined
    ) {
        return "Sem limite";
    }

    var valor = Number(captura.valor);
    var limiteAtencao = Number(captura.limiteAtencao);
    var limiteCritico = Number(captura.limiteCritico);

    if (![valor, limiteAtencao, limiteCritico].every(Number.isFinite)) {
        return "Sem limite";
    }

    if (CODIGOS_REDE.includes(captura.codigo)) {
        var limiteCriticoRede = Math.min(limiteAtencao, limiteCritico);
        var limiteAtencaoRede = Math.max(limiteAtencao, limiteCritico);

        if (valor <= limiteCriticoRede) return "Crítico";
        if (valor <= limiteAtencaoRede) return "Atenção";
        return "Normal";
    }

    if (valor >= limiteCritico) return "Crítico";
    if (valor >= limiteAtencao) return "Atenção";
    return "Normal";
}

function buscarUltimasMedidas(req, res) {
    const limite_linhas = 7;
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);

    if (
        !Number.isInteger(idMaquina) || idMaquina <= 0
        || !Number.isInteger(idEmpresa) || idEmpresa <= 0
    ) {
        return res.status(400).send("Informe uma máquina e uma empresa válidas.");
    }

    medidaModel.buscarUltimasMedidas(idMaquina, idEmpresa, limite_linhas).then(function (resultado) {
        res.status(200).json(resultado);
    }).catch(function (erro) {
        console.error("Erro ao buscar as últimas capturas:", erro.message);
        res.status(500).send("Não foi possível consultar as capturas.");
    });
}

function buscarMedidasEmTempoReal(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);

    if (
        !Number.isInteger(idMaquina) || idMaquina <= 0
        || !Number.isInteger(idEmpresa) || idEmpresa <= 0
    ) {
        return res.status(400).send("Informe uma máquina e uma empresa válidas.");
    }

    medidaModel.buscarMedidasEmTempoReal(idMaquina, idEmpresa).then(function (resultado) {
        res.status(200).json(resultado);
    }).catch(function (erro) {
        console.error("Erro ao buscar a captura mais recente:", erro.message);
        res.status(500).send("Não foi possível consultar a captura mais recente.");
    });
}

function buscarCapturasPorComponente(req, res) {
    var idEmpresa = Number(req.query.idEmpresa);
    var codigoComponente = String(req.params.codigo || "").toUpperCase();

    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma empresa válida.");
    }

    if (!CODIGOS_PERMITIDOS.includes(codigoComponente)) {
        return res.status(400).send("Informe um componente válido.");
    }

    medidaModel.buscarCapturasPorComponente(
        idEmpresa,
        codigoComponente,
        LIMITE_CAPTURAS_COMPONENTE
    ).then(function (resultado) {
        var capturasClassificadas = resultado.map(function (captura) {
            return Object.assign({}, captura, {
                nivel: classificarCaptura(captura)
            });
        });

        res.status(200).json(capturasClassificadas);
    }).catch(function (erro) {
        console.error("Erro ao buscar capturas por componente:", erro.message);
        res.status(500).send("Não foi possível consultar as capturas do componente.");
    });
}

function inicioDaSemana(data) {
    var inicio = new Date(data);
    var diasDesdeSegunda = (inicio.getDay() + 6) % 7;
    inicio.setHours(0, 0, 0, 0);
    inicio.setDate(inicio.getDate() - diasDesdeSegunda);
    return inicio;
}

function formatarInicioSemana(data) {
    return data.toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit"
    });
}

function identificarIncidentes(capturas) {
    var estados = new Map();
    var incidentes = [];

    capturas.slice().sort(function (a, b) {
        return new Date(a.momento) - new Date(b.momento);
    }).forEach(function (captura) {
        var momento = new Date(captura.momento);
        if (!Number.isFinite(momento.getTime())) return;

        var chave = captura.idMaquina + "|" + captura.codigo;
        var anterior = estados.get(chave);
        var nivel = classificarCaptura(captura);
        var temProblema = nivel == "Atenção" || nivel == "Crítico";
        var intervaloLongo = anterior
            && momento.getTime() - anterior.momento.getTime() > INTERVALO_NOVO_INCIDENTE_MS;

        if (temProblema) {
            var deveIniciar = !anterior
                || anterior.nivel == "Normal"
                || anterior.nivel == "Sem limite"
                || intervaloLongo;

            if (deveIniciar) {
                var incidente = {
                    idMaquina: captura.idMaquina,
                    nomeMaquina: captura.nomeMaquina,
                    codigo: captura.codigo,
                    componente: NOMES_COMPONENTES[captura.codigo],
                    nivel: nivel,
                    inicio: momento,
                    ultimaLeitura: momento
                };
                incidentes.push(incidente);
                estados.set(chave, { nivel, momento, incidente });
                return;
            }

            anterior.incidente.ultimaLeitura = momento;
            if (nivel == "Crítico") anterior.incidente.nivel = "Crítico";
            estados.set(chave, { nivel, momento, incidente: anterior.incidente });
            return;
        }

        estados.set(chave, { nivel, momento, incidente: null });
    });

    return incidentes;
}

function montarResumoGerencial(capturas, quantidadeSemanas) {
    quantidadeSemanas = quantidadeSemanas || QUANTIDADE_SEMANAS_RESUMO;
    var incidentes = identificarIncidentes(capturas);
    var semanaAtual = inicioDaSemana(new Date());
    var primeiraSemana = new Date(semanaAtual);
    primeiraSemana.setDate(primeiraSemana.getDate() - (quantidadeSemanas - 1) * 7);

    var semanas = [];
    for (var indice = 0; indice < quantidadeSemanas; indice++) {
        var inicio = new Date(primeiraSemana);
        inicio.setDate(inicio.getDate() + indice * 7);
        semanas.push({
            inicio,
            semana: formatarInicioSemana(inicio),
            atencao: 0,
            critico: 0
        });
    }

    var porMaquina = new Map();
    var porComponente = new Map();
    var incidentesSemanaAtual = [];

    incidentes.forEach(function (incidente) {
        var inicioSemanaIncidente = inicioDaSemana(incidente.inicio);
        var diferencaSemanas = Math.floor(
            (inicioSemanaIncidente - primeiraSemana) / (7 * 24 * 60 * 60 * 1000)
        );

        if (diferencaSemanas < 0 || diferencaSemanas >= semanas.length) return;

        var campo = incidente.nivel == "Crítico" ? "critico" : "atencao";
        semanas[diferencaSemanas][campo]++;

        var maquina = porMaquina.get(incidente.idMaquina) || {
            idMaquina: incidente.idMaquina,
            nome: incidente.nomeMaquina,
            quantidade: 0
        };
        maquina.quantidade++;
        porMaquina.set(incidente.idMaquina, maquina);

        porComponente.set(
            incidente.componente,
            (porComponente.get(incidente.componente) || 0) + 1
        );

        if (inicioSemanaIncidente.getTime() == semanaAtual.getTime()) {
            incidentesSemanaAtual.push(incidente);
        }
    });

    var maquinasAfetadas = new Set(incidentesSemanaAtual.map(function (incidente) {
        return incidente.idMaquina;
    }));

    return {
        periodoSemanas: quantidadeSemanas,
        kpis: {
            incidentesSemana: incidentesSemanaAtual.length,
            maquinasAfetadas: maquinasAfetadas.size,
            incidentesCriticos: incidentesSemanaAtual.filter(function (incidente) {
                return incidente.nivel == "Crítico";
            }).length
        },
        incidentesSemanais: semanas.map(function (semana) {
            return {
                semana: semana.semana,
                atencao: semana.atencao,
                critico: semana.critico
            };
        }),
        maquinasComMaisIncidentes: Array.from(porMaquina.values())
            .sort(function (a, b) { return b.quantidade - a.quantidade; })
            .slice(0, 5),
        incidentesPorComponente: Array.from(porComponente.entries())
            .map(function (entrada) {
                return { componente: entrada[0], quantidade: entrada[1] };
            })
            .sort(function (a, b) { return b.quantidade - a.quantidade; })
    };
}

function buscarResumoGerencial(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);

    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma empresa válida.");
    }

    var dias = Number(req.query.dias || 56);
    var idMaquina = req.query.idMaquina ? Number(req.query.idMaquina) : null;
    var codigo = String(req.query.codigo || "TODOS").toUpperCase();
    var codigosValidos = CODIGOS_PERMITIDOS.concat("TODOS");
    if (![7, 30, 90, 56].includes(dias)) {
        return res.status(400).send("Período inválido. Use 7, 30, 56 ou 90 dias.");
    }
    if (idMaquina !== null && (!Number.isInteger(idMaquina) || idMaquina <= 0)) {
        return res.status(400).send("Informe uma máquina válida.");
    }
    if (!codigosValidos.includes(codigo)) {
        return res.status(400).send("Informe uma métrica válida.");
    }
    var quantidadeSemanas = dias === 56 ? 8 : Math.ceil(dias / 7) + 1;
    medidaModel.buscarCapturasParaResumo(
        idEmpresa,
        dias,
        LIMITE_CAPTURAS_RESUMO,
        idMaquina,
        codigo
    ).then(function (capturas) {
        res.status(200).json(montarResumoGerencial(capturas, quantidadeSemanas));
    }).catch(function (erro) {
        console.error("Erro ao montar resumo gerencial:", erro.message);
        res.status(500).send("Não foi possível montar o resumo gerencial.");
    });
}

function buscarCorrelacaoProcessos(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var limite = Number(req.query.limite || 10);
    var dias = Number(req.query.dias || 30);

    if (!Number.isInteger(idMaquina) || idMaquina <= 0) {
        return res.status(400).send("Informe uma máquina válida.");
    }
    if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
        return res.status(400).send("O limite deve ser um inteiro entre 1 e 100.");
    }
    if (![1, 7, 30].includes(dias)) {
        return res.status(400).send("Período inválido. Use 1, 7 ou 30 dias.");
    }

    medidaModel.buscarCorrelacaoProcessos(idMaquina, limite, dias)
        .then(function (resultado) {
            if (resultado.length > 0) {
                res.status(200).json(resultado);
            } else {
                res.status(204).send("Nenhum dado de correlação encontrado!");
            }
        })
        .catch(function (erro) {
            console.log("Erro ao buscar correlação de processos:", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function buscarAplicativosAtuais(req, res) {
    var idMaquina = req.params.idMaquina;

    if (!idMaquina) {
        return res.status(400).send("O idMaquina está indefiniddo!");
    }

    medidaModel.buscarAplicativosAtuais(idMaquina)
        .then(function (resultado) {
            if (resultado.length > 0) {
                res.status(200).json(resultado);
            } else {
                res.status(204).send("Nenhum aplicativo encontrado para esta máquina!");
            }
        })
        .catch(function (erro) {
            console.log("Erro ao buscar aplicativos atuais:", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function escaparTextoPdf(texto) {
    return String(texto ?? "")
        .replace(/\u2014/g, "-")
        .replace(/\u2026/g, "...")
        .replace(/[^\x20-\xFF]/g, " ")
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
}

function formatarDecimalPt(valor, casas = 1) {
    return Number(valor || 0).toFixed(casas).replace(".", ",");
}

function montarPdfRelatorioProcessos(dados) {
    const comandos = [];
    const margemEsq = 28;
    const larguraBloco = 539;
    const colValorX = 345;

    const escrever = (texto, x, y, tamanho = 9, negrito = false, corRgb = "0.12 0.16 0.22") => {
        const fonte = negrito ? "/F2" : "/F1";
        comandos.push(
            `${corRgb} rg BT ${fonte} ${tamanho} Tf ${x} ${y} Td (${escaparTextoPdf(texto)}) Tj ET`
        );
    };

    // Cabeçalho superior vermelho (padrão MonFire)
    comandos.push("0.84 0.13 0.13 rg 0 780 595 62 re f");
    escrever("MonFire", margemEsq, 814, 17, true, "1 1 1");
    escrever(
        "Monitoramento preditivo de servidores - relatório de processos",
        margemEsq,
        795,
        9.5,
        false,
        "1 1 1"
    );

    let y = 766;

    const desenharSecaoPares = (titulo, linhas) => {
        const alturaCabecalho = 18;
        const alturaLinha = 15.5;

        // Faixa azul-marinho da seção
        comandos.push(`0.10 0.14 0.22 rg ${margemEsq} ${y - alturaCabecalho} ${larguraBloco} ${alturaCabecalho} re f`);
        escrever(titulo.toUpperCase(), margemEsq + 8, y - 12.5, 8.5, true, "1 1 1");
        y -= alturaCabecalho;

        linhas.forEach((linha, indice) => {
            const yTopo = y;
            const yBase = y - alturaLinha;

            if (indice % 2 === 1) {
                comandos.push(`0.95 0.96 0.98 rg ${margemEsq} ${yBase} ${larguraBloco} ${alturaLinha} re f`);
            }

            // Borda vertical esquerda sutil
            comandos.push(`0.78 0.82 0.88 RG 0.8 w ${margemEsq} ${yBase} m ${margemEsq} ${yTopo} l S`);

            escrever(linha[0], margemEsq + 8, yBase + 4.5, 8.8, false, "0.18 0.22 0.28");
            escrever(linha[1], colValorX, yBase + 4.5, 8.8, true, "0.10 0.14 0.22");
            y = yBase;
        });

        y -= 8;
    };

    desenharSecaoPares("Identificação", [
        ["Servidor", dados.nomeMaquina],
        ["Empresa", dados.nomeEmpresa],
        ["Período analisado", dados.labelPeriodo],
        ["Capturas analisadas", String(dados.totalCapturasPeriodo)],
        ["Última captura", dados.ultimaCaptura]
    ]);

    desenharSecaoPares("Utilização de Processos e RAM", [
        ["Processos ativos na instância", `${dados.totalProcessos} processos (${dados.totalAplicativos} aplicativos)`],
        ["Maior consumo de RAM", `${dados.maiorConsumidorNome} (${formatarDecimalPt(dados.maiorConsumidorMb, 1)} MB)`],
        ["Uso atual de RAM", `${formatarDecimalPt(dados.usoRamPct, 1)}%`],
        ["Uso médio de RAM (período)", `${formatarDecimalPt(dados.mediaRamPeriodo, 1)}%`],
        ["Pico de uso de RAM (período)", `${formatarDecimalPt(dados.picoRamPeriodo, 1)}%`]
    ]);

    desenharSecaoPares("Limites Configurados", [
        ["Limite de atenção", `${formatarDecimalPt(dados.limiarAtencao, 1)}%`],
        ["Limite crítico", `${formatarDecimalPt(dados.limiarCritico, 1)}%`]
    ]);

    desenharSecaoPares("Estados e Concentração", [
        ["Risco de instabilidade atual", dados.nivelRisco],
        ["Média de processos ativos", `${formatarDecimalPt(dados.mediaProcessosPeriodo, 1)} processos`],
        ["Participação Top 3 processos", `${formatarDecimalPt(dados.pctTop3SobreUso, 1)}% da RAM`]
    ]);

    // Tabela Top 10 Processos no mesmo padrão visual
    const alturaCabecalhoTabela = 18;
    const alturaLinhaTabela = 15;
    comandos.push(`0.10 0.14 0.22 rg ${margemEsq} ${y - alturaCabecalhoTabela} ${larguraBloco} ${alturaCabecalhoTabela} re f`);
    escrever("TOP PROCESSOS EM EXECUÇÃO (MAIOR CONSUMO DE RAM)", margemEsq + 8, y - 12.5, 8.5, true, "1 1 1");
    y -= alturaCabecalhoTabela;

    // Cabeçalho das colunas
    comandos.push(`0.91 0.93 0.96 rg ${margemEsq} ${y - alturaLinhaTabela} ${larguraBloco} ${alturaLinhaTabela} re f`);
    comandos.push(`0.78 0.82 0.88 RG 0.8 w ${margemEsq} ${y - alturaLinhaTabela} m ${margemEsq} ${y} l S`);
    escrever("#", margemEsq + 8, y - 10.5, 8.3, true, "0.10 0.14 0.22");
    escrever("Processo", margemEsq + 30, y - 10.5, 8.3, true, "0.10 0.14 0.22");
    escrever("Status", 345, y - 10.5, 8.3, true, "0.10 0.14 0.22");
    escrever("Memória", 465, y - 10.5, 8.3, true, "0.10 0.14 0.22");
    y -= alturaLinhaTabela;

    dados.top10Aplicativos.forEach((app, idx) => {
        const yTopo = y;
        const yBase = y - alturaLinhaTabela;
        const qtd = Number(app.qtdInstancias || 1);
        const nomeExibido = qtd > 1 ? `${app.nome} (${qtd})` : app.nome;

        if (idx % 2 === 1) {
            comandos.push(`0.95 0.96 0.98 rg ${margemEsq} ${yBase} ${larguraBloco} ${alturaLinhaTabela} re f`);
        }
        comandos.push(`0.78 0.82 0.88 RG 0.8 w ${margemEsq} ${yBase} m ${margemEsq} ${yTopo} l S`);

        escrever(String(idx + 1), margemEsq + 8, yBase + 4.2, 8.3, false, "0.18 0.22 0.28");
        escrever(nomeExibido.slice(0, 44), margemEsq + 30, yBase + 4.2, 8.3, false, "0.18 0.22 0.28");
        escrever(String(app.status || "Ativo"), 345, yBase + 4.2, 8.3, false, "0.18 0.22 0.28");
        escrever(`${formatarDecimalPt(app.memoriaMb, 1)} MB`, 465, yBase + 4.2, 8.3, true, "0.10 0.14 0.22");
        y = yBase;
    });

    y -= 8;

    desenharSecaoPares("Geração", [
        ["Relatório gerado em", dados.geradoEm]
    ]);

    const streamBuffer = Buffer.from(comandos.join("\n"), "latin1");

    const objetos = [
        Buffer.from("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n", "latin1"),
        Buffer.from("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n", "latin1"),
        Buffer.from(
            "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
            "/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
            "latin1"
        ),
        Buffer.from(
            "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
            "latin1"
        ),
        Buffer.from(
            "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
            "latin1"
        ),
        Buffer.concat([
            Buffer.from(`6 0 obj\n<< /Length ${streamBuffer.length} >>\nstream\n`, "latin1"),
            streamBuffer,
            Buffer.from("\nendstream\nendobj\n", "latin1")
        ])
    ];

    const cabecalho = Buffer.from("%PDF-1.4\n", "latin1");
    const offsets = [0];
    let posicaoAtual = cabecalho.length;

    objetos.forEach((obj) => {
        offsets.push(posicaoAtual);
        posicaoAtual += obj.length;
    });

    const linhasXref = [
        `xref\n0 ${objetos.length + 1}\n`,
        "0000000000 65535 f \n",
        ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    ];
    const xrefBuffer = Buffer.from(linhasXref.join(""), "latin1");
    const trailerBuffer = Buffer.from(
        `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${posicaoAtual}\n%%EOF\n`,
        "latin1"
    );

    return Buffer.concat([cabecalho, ...objetos, xrefBuffer, trailerBuffer]);
}

async function publicarPdfNoSlack(pdfBuffer, nomeArquivo, titulo, comentarioInicial) {
    const token = (process.env.SLACK_BOT_TOKEN || "").trim();
    const channelId = (process.env.SLACK_RELATORIO_CHANNEL_ID || "").trim();

    if (!token || !channelId) {
        throw new Error(
            "Integração de relatórios com o Slack não configurada no servidor (SLACK_BOT_TOKEN / SLACK_RELATORIO_CHANNEL_ID)."
        );
    }

    const respUrl = await fetch("https://slack.com/api/files.getUploadURLExternal", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/x-www-form-urlencoded; charset=utf-8"
        },
        body: new URLSearchParams({
            filename: nomeArquivo,
            length: String(pdfBuffer.length)
        })
    });

    const dadosUrl = await respUrl.json();
    if (!dadosUrl.ok || !dadosUrl.upload_url || !dadosUrl.file_id) {
        throw new Error(`Slack recusou o início do upload: ${dadosUrl.error || "erro desconhecido"}`);
    }

    const respUpload = await fetch(dadosUrl.upload_url, {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: pdfBuffer
    });

    if (!respUpload.ok) {
        throw new Error(`Falha ao enviar os bytes do PDF ao Slack (HTTP ${respUpload.status}).`);
    }

    const respCompletar = await fetch("https://slack.com/api/files.completeUploadExternal", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8"
        },
        body: JSON.stringify({
            files: [{ id: dadosUrl.file_id, title: titulo }],
            channel_id: channelId,
            initial_comment: comentarioInicial
        })
    });

    const dadosCompletar = await respCompletar.json();
    if (!dadosCompletar.ok) {
        throw new Error(`Slack recusou finalizar o envio do relatório: ${dadosCompletar.error || "erro desconhecido"}`);
    }
}

async function enviarRelatorioProcessosSlack(req, res) {
    const idMaquina = Number(req.params.idMaquina);
    const idEmpresa = Number(req.query.idEmpresa) > 0 ? Number(req.query.idEmpresa) : null;
    const diasBruto = Number(req.query.periodo);
    const dias = [1, 7, 30].includes(diasBruto) ? diasBruto : 30;

    if (!Number.isInteger(idMaquina) || idMaquina <= 0) {
        return res.status(400).json({ mensagem: "Máquina inválida para geração do relatório." });
    }

    try {
        const [contextoLista, aplicativos, historicoCorrelacao] = await Promise.all([
            medidaModel.buscarContextoRelatorioProcessos(idMaquina, idEmpresa),
            medidaModel.buscarAplicativosAtuais(idMaquina),
            medidaModel.buscarCorrelacaoProcessos(idMaquina, 50, dias)
        ]);

        if (!Array.isArray(aplicativos) || aplicativos.length === 0) {
            return res.status(404).json({
                mensagem: "Não há capturas de processos suficientes para gerar o relatório desta máquina."
            });
        }

        const contexto = (contextoLista && contextoLista[0]) || {};
        const nomeMaquina = contexto.nomeMaquina || `Máquina ${idMaquina}`;
        const nomeEmpresa = contexto.nomeEmpresa || "MonFire";

        const listaOrdenada = [...aplicativos].sort(
            (a, b) => Number(b.memoriaMb) - Number(a.memoriaMb)
        );
        const top10Aplicativos = listaOrdenada.slice(0, 10);
        const maiorConsumidor = listaOrdenada[0];

        const totalProcessos = listaOrdenada.reduce(
            (soma, item) => soma + Number(item.qtdInstancias || 1),
            0
        );
        const usoRamPct = Number(maiorConsumidor.usoRamPct || 0);
        const limiarAtencao = maiorConsumidor.limiteAtencao !== null && maiorConsumidor.limiteAtencao !== undefined
            ? Number(maiorConsumidor.limiteAtencao)
            : 45;
        const limiarCritico = maiorConsumidor.limiteCritico !== null && maiorConsumidor.limiteCritico !== undefined
            ? Number(maiorConsumidor.limiteCritico)
            : 60;

        const ramTotalProcessosMb = listaOrdenada.reduce(
            (soma, item) => soma + Number(item.memoriaMb || 0),
            0
        );
        const ramTop3Mb = listaOrdenada
            .slice(0, 3)
            .reduce((soma, item) => soma + Number(item.memoriaMb || 0), 0);
        const pctTop3SobreUso = ramTotalProcessosMb > 0
            ? (ramTop3Mb / ramTotalProcessosMb) * usoRamPct
            : 0;

        let nivelRisco = "Baixo";
        if (usoRamPct >= limiarCritico || pctTop3SobreUso >= limiarCritico) {
            nivelRisco = "Alto";
        } else if (usoRamPct >= limiarAtencao || pctTop3SobreUso >= limiarAtencao) {
            nivelRisco = "Moderado";
        }

        const hist = Array.isArray(historicoCorrelacao) ? historicoCorrelacao : [];
        const mediaProcessosPeriodo = hist.length > 0
            ? hist.reduce((s, item) => s + Number(item.totalProcessos || 0), 0) / hist.length
            : totalProcessos;
        const mediaRamPeriodo = hist.length > 0
            ? hist.reduce((s, item) => s + Number(item.usoRamPct || 0), 0) / hist.length
            : usoRamPct;
        const picoRamPeriodo = hist.length > 0
            ? Math.max(...hist.map((item) => Number(item.usoRamPct || 0)))
            : usoRamPct;

        const labelPeriodo = dias === 1
            ? "Últimas 24 horas"
            : `Últimos ${dias} dias`;

        const agora = new Date();
        const geradoEm = agora.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
        const slugMaquina = nomeMaquina.replace(/[^a-zA-Z0-9_-]+/g, "-") || `maquina-${idMaquina}`;

        const pdfBuffer = montarPdfRelatorioProcessos({
            nomeEmpresa,
            nomeMaquina,
            labelPeriodo,
            geradoEm,
            ultimaCaptura: maiorConsumidor.dataHora || geradoEm,
            totalCapturasPeriodo: hist.length || 1,
            totalProcessos,
            totalAplicativos: listaOrdenada.length,
            maiorConsumidorNome: maiorConsumidor.nome,
            maiorConsumidorMb: Number(maiorConsumidor.memoriaMb || 0),
            usoRamPct,
            pctTop3SobreUso,
            nivelRisco,
            limiarAtencao,
            limiarCritico,
            mediaProcessosPeriodo,
            mediaRamPeriodo,
            picoRamPeriodo,
            top10Aplicativos
        });

        const nomeArquivo = `relatorio-processos-${slugMaquina}-${Date.now()}.pdf`;
        const titulo = `Relatório de Análise de Processos - ${nomeMaquina}`;
        const comentarioInicial =
            `:page_facing_up: *Relatório de Análise de Processos - MonFire*\n` +
            `*Servidor:* ${nomeMaquina}\n` +
            `*Período:* ${labelPeriodo}\n` +
            `*Processos ativos:* ${totalProcessos} | *Uso de RAM:* ${formatarDecimalPt(usoRamPct, 1)}% | *Risco:* ${nivelRisco}`;

        await publicarPdfNoSlack(pdfBuffer, nomeArquivo, titulo, comentarioInicial);

        return res.status(200).json({
            mensagem: `Relatório enviado ao Slack (${nomeMaquina}).`
        });
    } catch (erro) {
        console.error("Erro ao enviar relatório de processos ao Slack:", erro);
        return res.status(500).json({
            mensagem: erro.message || "Não foi possível gerar e enviar o relatório ao Slack."
        });
    }
}

module.exports = {
    buscarUltimasMedidas,
    buscarMedidasEmTempoReal,
    buscarCapturasPorComponente,
    buscarResumoGerencial,
    buscarCorrelacaoProcessos,
    buscarAplicativosAtuais,
    enviarRelatorioProcessosSlack,
    montarResumoGerencial
};
