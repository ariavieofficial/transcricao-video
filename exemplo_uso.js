const VideoTranscriber = require('./transcriber');
require('dotenv').config();

/**
 * Exemplo de uso programático da classe VideoTranscriber
 */
async function exemploDeUso() {
    try {
        console.log('📋 Exemplo de uso do VideoTranscriber');
        console.log('====================================\n');

        // Verifica se a API key está configurada
        if (!process.env.OPENAI_API_KEY) {
            console.error('❌ Configure primeiro sua OPENAI_API_KEY no arquivo .env');
            return;
        }

        // Cria uma instância do transcritor
        const transcriber = new VideoTranscriber();

        // Exemplo de múltiplos vídeos (substitua pelos seus arquivos)
        const videosParaTranscrever = [
            './video1.mp4',
            './apresentacao.mp4',
            './aula.mp4'
        ];

        console.log(`🎯 Preparando para transcrever ${videosParaTranscrever.length} vídeos...\n`);

        // Processa cada vídeo
        for (let i = 0; i < videosParaTranscrever.length; i++) {
            const videoPath = videosParaTranscrever[i];
            
            console.log(`📹 Processando vídeo ${i + 1}/${videosParaTranscrever.length}: ${videoPath}`);
            
            // Verifica se o arquivo existe antes de tentar processar
            const fs = require('fs');
            if (!fs.existsSync(videoPath)) {
                console.log(`⏭️  Pulando: arquivo não encontrado\n`);
                continue;
            }

            const resultado = await transcriber.processVideo(videoPath);

            if (resultado.success) {
                console.log(`✅ Sucesso! Transcrição salva em: ${resultado.transcriptionPath}`);
                console.log(`⏱️  Tempo: ${resultado.duration}`);
                console.log(`📝 Preview: ${resultado.transcription.substring(0, 100)}...\n`);
            } else {
                console.log(`❌ Erro: ${resultado.error}\n`);
            }

            // Pequena pausa entre processamentos
            await new Promise(resolve => setTimeout(resolve, 1000));
        }

        console.log('🎉 Processamento concluído!');

    } catch (error) {
        console.error('💥 Erro no exemplo:', error.message);
    }
}

/**
 * Exemplo de transcrição com configurações personalizadas
 */
async function exemploPersonalizado() {
    try {
        console.log('\n🛠️  Exemplo com configurações personalizadas');
        console.log('=============================================\n');

        const transcriber = new VideoTranscriber();
        
        // Simular processamento de um vídeo específico
        const videoPath = './meu_video.mp4';
        
        console.log('📊 Estatísticas antes do processamento:');
        console.log(`   - Arquivo: ${videoPath}`);
        
        // Verificar tamanho do arquivo se existir
        const fs = require('fs');
        if (fs.existsSync(videoPath)) {
            const stats = fs.statSync(videoPath);
            const tamanhoMB = (stats.size / (1024 * 1024)).toFixed(2);
            console.log(`   - Tamanho: ${tamanhoMB} MB`);
        }

        console.log('   - Idioma: Português (pt)');
        console.log('   - Modelo: whisper-1');
        console.log('   - Formato: text\n');

        // Processo de transcrição (comentado para não gerar erro sem arquivo)
        /*
        const resultado = await transcriber.processVideo(videoPath);
        
        if (resultado.success) {
            console.log('📈 Resultados:');
            console.log(`   - Sucesso: ${resultado.success}`);
            console.log(`   - Duração: ${resultado.duration}`);
            console.log(`   - Arquivo gerado: ${resultado.transcriptionPath}`);
            console.log(`   - Tamanho do texto: ${resultado.transcription.length} caracteres`);
        }
        */

        console.log('💡 Para testar, coloque um arquivo .mp4 na pasta e descomente o código acima');

    } catch (error) {
        console.error('❌ Erro no exemplo personalizado:', error.message);
    }
}

// Função principal do exemplo
async function main() {
    console.log('🚀 Iniciando exemplos de uso...\n');
    
    await exemploDeUso();
    await exemploPersonalizado();
    
    console.log('\n📚 Para usar na linha de comando:');
    console.log('   node transcriber.js caminho/para/video.mp4');
    console.log('\n📖 Consulte o README.md para mais informações');
}

// Executa os exemplos se este arquivo for executado diretamente
if (require.main === module) {
    main().catch(console.error);
} 