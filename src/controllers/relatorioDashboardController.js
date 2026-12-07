const picoModel = require('../models/picoModel');
const picoController = require('./picoController');
const medidaModel = require('../models/medidaModel');
const maquinaModel = require('../models/maquinaModel');
const medidaController = require('./medidaController');
const { gerarPdfRelatorioCpu, enviarPdfSlack } = require('./cpuController');

const codigos = ['CPU_USO', 'RAM_USO', 'DISCO_USO', 'REDE_RECEBIDA', 'REDE_ENVIADA'];
const nomes = {
    CPU_USO: 'CPU', RAM_USO: 'RAM', DISCO_USO: 'Disco',
    REDE_RECEBIDA: 'Rede recebida', REDE_ENVIADA: 'Rede enviada', TODOS: 'Todas as métricas'
};
const ultimosEnvios = new Map();
const enviosEmAndamento = new Set();

function idPositivo(valor) {
    const id = Number(valor);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function lerFiltros(tipo, corpo) {
    const dias = Number(corpo.dias);
    const codigo = String(corpo.codigo || '').toUpperCase();
    const periodos = tipo === 'especifica' ? [7, 30, 90] : [1, 7, 30];
    if (!periodos.includes(dias) || (!codigos.includes(codigo) && !(tipo === 'especifica' && codigo === 'TODOS'))) {
        return null;
    }

    let idMaquinas = null;
    if (tipo === 'picos') {
        if (corpo.idMaquinas !== null && corpo.idMaquinas !== undefined) {
            if (!Array.isArray(corpo.idMaquinas) || !corpo.idMaquinas.length) return null;
            idMaquinas = corpo.idMaquinas.map(idPositivo);
            if (idMaquinas.some(id => id === null) || new Set(idMaquinas).size !== idMaquinas.length) return null;
        }
    } else if (corpo.idMaquina !== null && corpo.idMaquina !== undefined && corpo.idMaquina !== 'todas' && corpo.idMaquina !== '') {
        const id = idPositivo(corpo.idMaquina);
        if (id === null) return null;
        idMaquinas = [id];
    }
    return { dias, codigo, idMaquinas };
}

function textoPicos(tipo, filtros, agregados, boxplots) {
    const totais = agregados.reduce((acc, linha) => {
        const quantidade = Number(linha.quantidade) || 0;
        acc.leituras += quantidade;
        if (linha.nivel === 'CRITICO') acc.criticas += quantidade;
        acc.maquinas.add(Number(linha.idMaquina));
        const hora = Number(linha.hora);
        acc.horas.set(hora, (acc.horas.get(hora) || 0) + quantidade);
        return acc;
    }, { leituras: 0, criticas: 0, maquinas: new Set(), horas: new Map() });
    const hora = [...totais.horas].sort((a, b) => b[1] - a[1])[0];
    const maquinas = picoController.montarBoxplot(boxplots);
    const amostras = maquinas.reduce((total, item) => total + item.quantidade, 0);
    const maisVariavel = maquinas.filter(item => item.quantidade >= 4)
        .sort((a, b) => (b.q3 - b.q1) - (a.q3 - a.q1))[0];
    let leituraMediana = 'Amostra insuficiente';
    if (maisVariavel && maisVariavel.limiteAtencao !== null && maisVariavel.limiteCritico !== null) {
        const rede = filtros.codigo.startsWith('REDE_');
        const critico = rede ? Math.min(maisVariavel.limiteAtencao, maisVariavel.limiteCritico) : maisVariavel.limiteCritico;
        const atencao = rede ? Math.max(maisVariavel.limiteAtencao, maisVariavel.limiteCritico) : maisVariavel.limiteAtencao;
        leituraMediana = (rede ? maisVariavel.mediana <= critico : maisVariavel.mediana >= critico) ? 'Critico'
            : (rede ? maisVariavel.mediana <= atencao : maisVariavel.mediana >= atencao) ? 'Atencao' : 'Normal';
    }
    return [
        `## ${tipo === 'picos' ? 'Momentos de maior estresse' : 'Visao Geral'}`,
        `Metrica: ${nomes[filtros.codigo]}`,
        `Periodo: ${filtros.dias === 1 ? 'Ultimas 24 horas' : `Ultimos ${filtros.dias} dias`}`,
        `Maquinas: ${filtros.idMaquinas ? filtros.idMaquinas.length + ' selecionada(s)' : 'Todas as ativas'}`,
        ...filtros.maquinasSelecionadas,
        `Capturas analisadas: ${amostras}`,
        `Leituras em atencao ou criticas: ${totais.leituras}`,
        `Leituras criticas: ${totais.criticas}`,
        `Maquinas afetadas: ${totais.maquinas.size}`,
        `Horario com mais ocorrencias: ${hora ? `${String(hora[0]).padStart(2, '0')}h` : 'Sem ocorrencias'}`,
        '## Distribuicao por maquina',
        ...(maquinas.length ? maquinas.slice(0, 5).map(item =>
            `${item.nome.slice(0, 35)}: ${item.quantidade} capturas, ${item.quantidade >= 4 ? 'mediana ' + item.mediana.toFixed(2) + ' ' + (item.unidadeMedida || '') : 'amostra insuficiente'}`
        ) : ['Sem capturas no periodo']),
        '## Leitura operacional',
        `Maior variacao: ${maisVariavel ? maisVariavel.nome.slice(0, 25) + ' (IQR ' + (maisVariavel.q3 - maisVariavel.q1).toFixed(2) + ')' : 'Amostra insuficiente'}`,
        `Mediana e limites: ${leituraMediana}`,
        `Relatorio gerado em: ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
    ].join('\n');
}

function textoEspecifica(filtros, capturas) {
    const resumo = medidaController.montarResumoGerencial(capturas, Math.ceil(filtros.dias / 7) + 1);
    return [
        '## Visao Especifica',
        `Metrica: ${nomes[filtros.codigo]}`,
        `Periodo: Ultimos ${filtros.dias} dias`,
        `Maquinas: ${filtros.idMaquinas ? filtros.idMaquinas.length + ' selecionada(s)' : 'Todas as ativas'}`,
        ...filtros.maquinasSelecionadas,
        `Capturas analisadas: ${capturas.length}`,
        `Incidentes nesta semana: ${resumo.kpis.incidentesSemana}`,
        `Maquinas afetadas nesta semana: ${resumo.kpis.maquinasAfetadas}`,
        `Incidentes criticos nesta semana: ${resumo.kpis.incidentesCriticos}`,
        '## Maquinas com mais incidentes',
        ...(resumo.maquinasComMaisIncidentes.length ? resumo.maquinasComMaisIncidentes.slice(0, 5)
            .map(item => `${item.nome.slice(0, 35)}: ${item.quantidade} incidentes`) : ['Nenhum incidente no periodo']),
        `Relatorio gerado em: ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
    ].join('\n');
}

async function enviar(req, res) {
    const tipo = req.params.tipo;
    const idEmpresa = idPositivo(req.params.idEmpresa);
    if (!['geral', 'especifica', 'picos'].includes(tipo) || !idEmpresa) {
        return res.status(400).json({ mensagem: 'Dashboard ou empresa inválida.' });
    }
    const filtros = lerFiltros(tipo, req.body || {});
    if (!filtros) return res.status(400).json({ mensagem: 'Filtros do relatório inválidos.' });
    const token = process.env.SLACK_BOT_TOKEN;
    const canal = process.env.SLACK_RELATORIO_CHANNEL_ID;
    if (!token || !canal) return res.status(503).json({ mensagem: 'Slack não configurado para relatórios.' });

    const chave = `${tipo}:${idEmpresa}`;
    if (enviosEmAndamento.has(chave) || Date.now() - (ultimosEnvios.get(chave) || 0) < 60000) {
        return res.status(429).json({ mensagem: 'Aguarde um minuto antes de enviar outro relatório.' });
    }
    enviosEmAndamento.add(chave);
    try {
        if (!(await picoModel.validarEmpresa(idEmpresa)) ||
            filtros.idMaquinas && !(await picoModel.validarMaquinas(idEmpresa, filtros.idMaquinas))) {
            return res.status(400).json({ mensagem: 'Empresa ou máquinas inválidas para o relatório.' });
        }
        filtros.maquinasSelecionadas = [];
        if (filtros.idMaquinas) {
            const maquinas = await maquinaModel.listarPorEmpresa(idEmpresa);
            filtros.maquinasSelecionadas = filtros.idMaquinas.slice(0, 5).map(id => {
                const maquina = maquinas.find(item => Number(item.id) === id);
                return `Maquina ${id}: ${String(maquina?.nome || id).slice(0, 30)}`;
            });
            if (filtros.idMaquinas.length > 5) {
                filtros.maquinasSelecionadas.push(`Outras maquinas: ${filtros.idMaquinas.length - 5}`);
            }
        }
        let texto;
        if (tipo === 'especifica') {
            const capturas = await medidaModel.buscarCapturasParaResumo(
                idEmpresa, filtros.dias, 50000, filtros.idMaquinas ? filtros.idMaquinas[0] : null, filtros.codigo
            );
            texto = textoEspecifica(filtros, capturas);
        } else {
            const [agregados, boxplots] = await Promise.all([
                picoModel.buscarAgregados(idEmpresa, filtros.dias, filtros.codigo, filtros.idMaquinas),
                picoModel.buscarBoxplot(idEmpresa, filtros.dias, filtros.codigo, filtros.idMaquinas)
            ]);
            texto = textoPicos(tipo, filtros, agregados, boxplots);
        }
        const titulo = `Relatorio MonFire - ${tipo}`;
        const pdf = gerarPdfRelatorioCpu(texto, titulo);
        const nomeArquivo = `relatorio-${tipo}-${idEmpresa}-${Date.now()}.pdf`;
        await enviarPdfSlack(token, canal, nomeArquivo, pdf, titulo);
        ultimosEnvios.set(chave, Date.now());
        return res.status(200).json({ mensagem: 'Relatório PDF enviado ao Slack.' });
    } catch (erro) {
        console.error(`Erro ao enviar relatório da dashboard ${tipo}:`, erro);
        return res.status(500).json({ mensagem: 'Não foi possível gerar ou enviar o relatório ao Slack.' });
    } finally {
        enviosEmAndamento.delete(chave);
    }
}

module.exports = { enviar };
