const fs = require('fs-extra');
const path = require('path');
const OpenAI = require('openai');
const ffmpeg = require('fluent-ffmpeg');
require('dotenv').config();

// ============================================
// CONFIGURAÇÃO DA PASTA DE VÍDEOS
// ============================================
// Modifique esta variável para definir onde seus vídeos estão
const PASTA_VIDEOS = process.env.PASTA_VIDEOS || './videos';

// Você também pode definir no arquivo .env:
// PASTA_VIDEOS=/Users/usuario/Desktop/MeusVideos

class VideoTranscriber {
    constructor() {
        // Inicializa o cliente OpenAI
        this.openai = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY
        });
    }

    /**
     * Valida se o arquivo é um vídeo MP4 válido
     * @param {string} filePath - Caminho do arquivo
     * @returns {boolean} - True se válido
     */
    validateVideoFile(filePath) {
        if (!fs.existsSync(filePath)) {
            throw new Error(`Arquivo não encontrado: ${filePath}`);
        }

        const extension = path.extname(filePath).toLowerCase();
        if (extension !== '.mp4') {
            throw new Error('Apenas arquivos .mp4 são suportados');
        }

        return true;
    }

    /**
     * Extrai o áudio do vídeo e comprime se necessário
     * @param {string} videoPath - Caminho do arquivo de vídeo
     * @returns {Promise<string>} - Caminho do arquivo de áudio extraído
     */
    async extractAudio(videoPath) {
        return new Promise((resolve, reject) => {
            const videoDir = path.dirname(videoPath);
            const videoName = path.basename(videoPath, path.extname(videoPath));
            const audioPath = path.join(videoDir, `${videoName}_temp_audio.mp3`);

            console.log('🎵 Extraindo áudio do vídeo...');
            
            ffmpeg(videoPath)
                .toFormat('mp3')
                .audioBitrate('64k') // Bitrate baixo para reduzir tamanho
                .audioChannels(1)    // Mono para reduzir ainda mais
                .audioFrequency(16000) // Frequência otimizada para fala
                .on('start', (cmdline) => {
                    console.log('🔧 Processando:', cmdline.substring(0, 100) + '...');
                })
                .on('progress', (progress) => {
                    if (progress.percent) {
                        process.stdout.write(`\r⏳ Progresso: ${Math.round(progress.percent)}%`);
                    }
                })
                .on('end', () => {
                    console.log('\n✅ Áudio extraído com sucesso!');
                    
                    // Verifica o tamanho do arquivo de áudio
                    const stats = fs.statSync(audioPath);
                    const audioSizeInMB = stats.size / (1024 * 1024);
                    console.log(`📊 Tamanho do áudio: ${audioSizeInMB.toFixed(2)} MB`);
                    
                    if (audioSizeInMB > 25) {
                        // Se ainda for muito grande, rejeita
                        fs.unlinkSync(audioPath); // Remove arquivo temporário
                        reject(new Error(`Áudio muito grande (${audioSizeInMB.toFixed(2)} MB). Mesmo após compressão, excede 25MB.`));
                    } else {
                        resolve(audioPath);
                    }
                })
                .on('error', (err) => {
                    console.log('\n❌ Erro ao extrair áudio:', err.message);
                    reject(err);
                })
                .save(audioPath);
        });
    }

    /**
     * Transcreve o vídeo usando Whisper AI
     * @param {string} videoPath - Caminho do arquivo de vídeo
     * @returns {Promise<string>} - Texto transcrito
     */
    async transcribeVideo(videoPath) {
        let audioPath = null;
        
        try {
            console.log('🎥 Iniciando transcrição do vídeo...');
            console.log(`📁 Arquivo: ${videoPath}`);

            // Valida o arquivo
            this.validateVideoFile(videoPath);

            // Verifica o tamanho do vídeo original
            const stats = fs.statSync(videoPath);
            const videoSizeInMB = stats.size / (1024 * 1024);
            console.log(`📊 Tamanho do vídeo: ${videoSizeInMB.toFixed(2)} MB`);

            // Se o vídeo for maior que 25MB, extrai o áudio
            if (videoSizeInMB > 25) {
                console.log('⚠️  Vídeo muito grande, extraindo áudio...');
                audioPath = await this.extractAudio(videoPath);
            } else {
                console.log('✅ Vídeo dentro do limite, usando arquivo original');
                audioPath = videoPath;
            }

            // Cria um stream do arquivo (vídeo original ou áudio extraído)
            const fileStream = fs.createReadStream(audioPath);

            // Prepara configuração do Whisper
            const whisperConfig = {
                file: fileStream,
                model: 'whisper-1',
                response_format: 'text'
            };

            // Adiciona idioma apenas se especificado no .env
            const configuredLanguage = process.env.WHISPER_LANGUAGE;
            if (configuredLanguage && configuredLanguage.trim()) {
                whisperConfig.language = configuredLanguage.trim();
                console.log(`🌍 Idioma forçado: ${configuredLanguage}`);
            } else {
                console.log('🔍 Detectando idioma automaticamente...');
            }

            // Chama a API do Whisper
            console.log('🤖 Enviando para Whisper AI...');
            const transcription = await this.openai.audio.transcriptions.create(whisperConfig);

            console.log('✅ Transcrição concluída!');
            return transcription;

        } catch (error) {
            console.error('❌ Erro na transcrição:', error.message);
            throw error;
        } finally {
            // Remove arquivo de áudio temporário se foi criado
            if (audioPath && audioPath !== videoPath && fs.existsSync(audioPath)) {
                try {
                    fs.unlinkSync(audioPath);
                    console.log('🧹 Arquivo temporário removido');
                } catch (cleanupError) {
                    console.warn('⚠️  Não foi possível remover arquivo temporário:', audioPath);
                }
            }
        }
    }

    /**
     * Limpa o texto da transcrição removendo elementos desnecessários
     * @param {string} transcription - Texto transcrito bruto
     * @returns {string} - Texto limpo
     */
    cleanTranscription(transcription) {
        const cleanLevel = process.env.CLEAN_LEVEL || 'standard';
        console.log(`🧹 Aplicando limpeza: ${cleanLevel}`);
        
        return this.applyCleaningLevel(transcription, cleanLevel);
    }

    /**
     * Aplica diferentes níveis de limpeza ao texto
     * @param {string} text - Texto original
     * @param {string} level - Nível de limpeza (basic, standard, aggressive)
     * @returns {string} - Texto limpo
     */
    applyCleaningLevel(text, level) {
        let cleanText = text;

        // NÍVEL BÁSICO - Remove apenas marcas d'água óbvias
        if (level === 'basic') {
            cleanText = cleanText.replace(/Transcribed by https:\/\/otter\.ai/g, '');
            cleanText = cleanText.replace(/Edited by https:\/\/otter\.ai/g, '');
            cleanText = cleanText.replace(/Generated by OpenAI Whisper/g, '');
            return cleanText.trim();
        }

        // NÍVEL PADRÃO - Limpeza completa (recomendado)
        if (level === 'standard' || level === 'aggressive') {
            // Remove linhas repetitivas do Otter.ai e similares
            cleanText = cleanText.replace(/Transcribed by https:\/\/otter\.ai/gi, '');
            cleanText = cleanText.replace(/Edited by https:\/\/otter\.ai/gi, '');
            cleanText = cleanText.replace(/Generated by OpenAI Whisper/gi, '');
            cleanText = cleanText.replace(/Powered by.*$/gmi, '');
            cleanText = cleanText.replace(/Created by.*$/gmi, '');
            
            // Remove timestamps automáticos
            cleanText = cleanText.replace(/\[\d{2}:\d{2}:\d{2}\]/g, '');
            cleanText = cleanText.replace(/\d{2}:\d{2}:\d{2}/g, '');
            
            // Remove linhas vazias excessivas
            cleanText = cleanText.replace(/\n{3,}/g, '\n\n');
            
            // Remove espaços desnecessários
            cleanText = cleanText.replace(/[ \t]+$/gm, '');
            cleanText = cleanText.replace(/^[ \t]+/gm, '');
            
            // Remove linhas que são apenas caracteres especiais
            cleanText = cleanText.replace(/^[\s\-\=\*\._]+$/gm, '');
        }

        // NÍVEL AGRESSIVO - Remove duplicações e conteúdo repetitivo
        if (level === 'aggressive') {
            const lines = cleanText.split('\n');
            const cleanLines = [];
            const seenLines = new Set();
            let consecutiveEmptyLines = 0;
            
            for (const line of lines) {
                const trimmedLine = line.trim();
                
                // Controla linhas vazias consecutivas
                if (trimmedLine === '') {
                    consecutiveEmptyLines++;
                    if (consecutiveEmptyLines <= 1) {
                        cleanLines.push('');
                    }
                    continue;
                }
                
                consecutiveEmptyLines = 0;
                
                // Remove linhas muito curtas que podem ser ruído (menos de 3 caracteres)
                if (trimmedLine.length < 3) {
                    continue;
                }
                
                // Remove linhas duplicadas
                if (seenLines.has(trimmedLine)) {
                    console.log(`🗑️  Removendo linha duplicada: "${trimmedLine.substring(0, 50)}..."`);
                    continue;
                }
                
                // Filtra linhas que parecem ser marcas d'água ou metadata
                if (this.isWatermarkLine(trimmedLine)) {
                    console.log(`🗑️  Removendo marca d'água: "${trimmedLine}"`);
                    continue;
                }
                
                seenLines.add(trimmedLine);
                cleanLines.push(line);
            }
            
            cleanText = cleanLines.join('\n');
        }
        
        return cleanText.trim();
    }

    /**
     * Verifica se uma linha parece ser uma marca d'água ou metadata
     * @param {string} line - Linha de texto
     * @returns {boolean} - True se parecer ser marca d'água
     */
    isWatermarkLine(line) {
        // Linhas curtas com padrões específicos de marca d'água
        const exactWatermarks = [
            /^Transcribed by https:\/\/otter\.ai$/i,
            /^Edited by https:\/\/otter\.ai$/i,
            /^Generated by OpenAI Whisper$/i,
            /^Powered by.*$/i,
            /^Created by.*$/i,
            /^www\./i,
            /^https?:\/\//i
        ];
        
        // Verifica primeiro padrões exatos
        if (exactWatermarks.some(pattern => pattern.test(line))) {
            return true;
        }
        
        // Para linhas que contêm apenas copyright e similares (sem conteúdo real)
        if (line.length < 100) { // Só considera marca d'água se for linha curta
            const shortWatermarkPatterns = [
                /^©.*$/,
                /™$/,
                /®$/,
                /^Copyright.*$/i,
                /^All rights reserved.*$/i
            ];
            
            if (shortWatermarkPatterns.some(pattern => pattern.test(line))) {
                return true;
            }
        }
        
        // Linhas que são apenas repetições de organizações/serviços
        if (line.includes('UGA Extension Office of Communications') ||
            line.includes('New Thinking Allowed Foundation') ||
            (line.includes('otter.ai') && line.length < 50)) {
            return true;
        }
        
        return false;
    }

    /**
     * Salva a transcrição em um arquivo de texto
     * @param {string} videoPath - Caminho do vídeo original
     * @param {string} transcription - Texto transcrito
     * @returns {string} - Caminho do arquivo de transcrição salvo
     */
    async saveTranscription(videoPath, transcription) {
        try {
            // Limpa a transcrição antes de salvar
            const cleanTranscription = this.cleanTranscription(transcription);
            
            // Gera o nome do arquivo de transcrição
            const videoDir = path.dirname(videoPath);
            const videoName = path.basename(videoPath, path.extname(videoPath));
            const transcriptionPath = path.join(videoDir, `${videoName}_transcricao.txt`);

            // Verifica o formato de saída configurado
            const outputFormat = process.env.OUTPUT_FORMAT || 'pure';
            let finalContent;

            if (outputFormat === 'formatted') {
                // Formato com metadados e cabeçalhos
                const timestamp = new Date().toLocaleString('pt-BR');
                finalContent = `TRANSCRIÇÃO DO VÍDEO
====================
Arquivo original: ${path.basename(videoPath)}
Data da transcrição: ${timestamp}
Gerado por: Whisper AI

CONTEÚDO:
---------
${cleanTranscription}

====================
Fim da transcrição`;
                console.log(`📝 Formato: Com metadados e formatação`);
            } else {
                // Formato puro - apenas o texto
                finalContent = cleanTranscription;
                console.log(`📝 Formato: Apenas texto puro, sem metadados`);
            }

            // Salva o arquivo
            await fs.writeFile(transcriptionPath, finalContent, 'utf8');
            
            console.log(`💾 Transcrição salva em: ${transcriptionPath}`);
            console.log(`🧹 Texto limpo: ${cleanTranscription.length} caracteres (original: ${transcription.length})`);
            
            return transcriptionPath;

        } catch (error) {
            console.error('❌ Erro ao salvar transcrição:', error.message);
            throw error;
        }
    }

    /**
     * Processa todos os vídeos MP4 de uma pasta
     * @param {string} folderPath - Caminho da pasta com vídeos
     * @returns {Promise<Array>} - Array com resultados de cada vídeo
     */
    async processFolder(folderPath) {
        const startTime = Date.now();
        const results = [];

        try {
            console.log(`📁 Processando pasta: ${folderPath}`);
            console.log('=====================================\n');

            // Verifica se a pasta existe
            if (!fs.existsSync(folderPath)) {
                throw new Error(`Pasta não encontrada: ${folderPath}`);
            }

            // Lista todos os arquivos MP4 da pasta
            const files = fs.readdirSync(folderPath);
            const mp4Files = files.filter(file => 
                path.extname(file).toLowerCase() === '.mp4'
            );

            if (mp4Files.length === 0) {
                console.log('⚠️  Nenhum arquivo MP4 encontrado na pasta');
                return results;
            }

            console.log(`🎬 Encontrados ${mp4Files.length} arquivos MP4:`);
            mp4Files.forEach((file, index) => {
                console.log(`   ${index + 1}. ${file}`);
            });
            console.log('');

            // Processa cada vídeo
            for (let i = 0; i < mp4Files.length; i++) {
                const fileName = mp4Files[i];
                const fullPath = path.join(folderPath, fileName);
                
                console.log(`🎥 [${i + 1}/${mp4Files.length}] Processando: ${fileName}`);
                console.log('-'.repeat(50));

                const result = await this.processVideo(fullPath);
                results.push({
                    fileName,
                    fullPath,
                    ...result
                });

                console.log(''); // Linha em branco entre vídeos
                
                // Pequena pausa entre processamentos para não sobrecarregar a API
                if (i < mp4Files.length - 1) {
                    console.log('⏳ Aguardando 2 segundos antes do próximo vídeo...\n');
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }

            const endTime = Date.now();
            const totalDuration = (endTime - startTime) / 1000;

            console.log('📊 RESUMO FINAL');
            console.log('===============');
            console.log(`⏱️  Tempo total: ${totalDuration.toFixed(2)}s`);
            console.log(`📁 Pasta processada: ${folderPath}`);
            console.log(`🎬 Total de vídeos: ${mp4Files.length}`);
            
            const sucessos = results.filter(r => r.success).length;
            const erros = results.filter(r => !r.success).length;
            
            console.log(`✅ Sucessos: ${sucessos}`);
            console.log(`❌ Erros: ${erros}`);

            if (sucessos > 0) {
                console.log('\n📝 Arquivos de transcrição gerados:');
                results.filter(r => r.success).forEach((result, index) => {
                    console.log(`   ${index + 1}. ${path.basename(result.transcriptionPath)}`);
                });
            }

            if (erros > 0) {
                console.log('\n💥 Vídeos com erro:');
                results.filter(r => !r.success).forEach((result, index) => {
                    console.log(`   ${index + 1}. ${result.fileName} - ${result.error}`);
                });
            }

            return results;

        } catch (error) {
            console.error('❌ Erro ao processar pasta:', error.message);
            throw error;
        }
    }

    /**
     * Processa um vídeo completo (transcrição + salvamento)
     * @param {string} videoPath - Caminho do arquivo de vídeo
     * @returns {Promise<object>} - Resultado do processamento
     */
    async processVideo(videoPath) {
        const startTime = Date.now();
        
        try {
            console.log('🚀 Iniciando processamento do vídeo...');
            
            // Transcreve o vídeo
            const transcription = await this.transcribeVideo(videoPath);
            
            // Salva a transcrição
            const transcriptionPath = await this.saveTranscription(videoPath, transcription);
            
            const endTime = Date.now();
            const duration = (endTime - startTime) / 1000;
            
            const result = {
                success: true,
                videoPath,
                transcriptionPath,
                transcription,
                duration: `${duration.toFixed(2)}s`
            };

            console.log(`⏱️  Processamento concluído em ${result.duration}`);
            console.log('📊 Estatísticas:');
            console.log(`   - Caracteres: ${transcription.length}`);
            console.log(`   - Palavras (aprox.): ${transcription.split(' ').length}`);
            
            return result;

        } catch (error) {
            const endTime = Date.now();
            const duration = (endTime - startTime) / 1000;
            
            return {
                success: false,
                error: error.message,
                duration: `${duration.toFixed(2)}s`
            };
        }
    }
}

// Função principal
async function main() {
    try {
        // Verifica se a API key está configurada
        if (!process.env.OPENAI_API_KEY) {
            console.error('❌ ERRO: Variável de ambiente OPENAI_API_KEY não configurada');
            console.log('💡 Crie um arquivo .env com sua chave da OpenAI:');
            console.log('   OPENAI_API_KEY=sua_chave_aqui');
            process.exit(1);
        }

        // Cria uma instância do transcritor
        const transcriber = new VideoTranscriber();

        // Verifica os argumentos da linha de comando
        const inputPath = process.argv[2];
        const comando = process.argv[3];

        // Se não há argumentos, processa a pasta configurada
        if (!inputPath) {
            console.log('🚀 MODO PASTA AUTOMÁTICA');
            console.log('========================');
            console.log(`📁 Pasta configurada: ${PASTA_VIDEOS}`);
            console.log('');

            // Verifica se a pasta existe, se não, cria
            if (!fs.existsSync(PASTA_VIDEOS)) {
                console.log(`📁 Criando pasta: ${PASTA_VIDEOS}`);
                fs.mkdirSync(PASTA_VIDEOS, { recursive: true });
                console.log('✅ Pasta criada com sucesso!');
                console.log('💡 Coloque seus vídeos MP4 nesta pasta e execute novamente');
                process.exit(0);
            }

            const results = await transcriber.processFolder(PASTA_VIDEOS);
            
            if (results.length === 0) {
                console.log('');
                console.log('💡 Dica: Coloque arquivos .mp4 na pasta e execute novamente');
            }

            process.exit(0);
        }

        // Se o primeiro argumento é "--pasta" ou "-p", processa a pasta especificada
        if (inputPath === '--pasta' || inputPath === '-p') {
            const pastaEspecifica = comando;
            
            if (!pastaEspecifica) {
                console.log('❌ Especifique o caminho da pasta');
                console.log('📋 Uso: node transcriber.js --pasta /caminho/da/pasta');
                process.exit(1);
            }

            console.log('🚀 MODO PASTA ESPECÍFICA');
            console.log('========================');
            const results = await transcriber.processFolder(pastaEspecifica);
            process.exit(0);
        }

        // Modo tradicional: processa um vídeo específico
        console.log('🚀 MODO VÍDEO ÚNICO');
        console.log('===================');
        
        const result = await transcriber.processVideo(inputPath);
        
        if (result.success) {
            console.log('');
            console.log('🎉 SUCESSO! Vídeo transcrito com êxito');
            console.log(`📂 Arquivo de transcrição: ${result.transcriptionPath}`);
        } else {
            console.log('');
            console.log('💥 FALHA no processamento:');
            console.log(`   ${result.error}`);
            process.exit(1);
        }

    } catch (error) {
        console.error('❌ Erro inesperado:', error.message);
        process.exit(1);
    }
}

// Executa apenas se este arquivo for executado diretamente
if (require.main === module) {
    main();
}

module.exports = VideoTranscriber; 