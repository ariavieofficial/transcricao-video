#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const readline = require('readline');

/**
 * Script para configurar facilmente a pasta de vídeos
 */

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function pergunta(question) {
    return new Promise((resolve) => {
        rl.question(question, resolve);
    });
}

async function main() {
    console.log('🔧 CONFIGURADOR DE PASTA DE VÍDEOS');
    console.log('===================================\n');

    try {
        // Lê o arquivo .env atual
        let envContent = '';
        if (fs.existsSync('.env')) {
            envContent = fs.readFileSync('.env', 'utf8');
        }

        // Mostra configuração atual
        const match = envContent.match(/PASTA_VIDEOS=(.+)/);
        const pastaAtual = match ? match[1] : './videos';
        
        console.log(`📁 Pasta atual: ${pastaAtual}`);
        console.log('');

        console.log('💡 Exemplos de pastas:');
        console.log('   1. ./videos (pasta local)');
        console.log('   2. /Users/usuario/Desktop/MeusVideos');
        console.log('   3. /Users/usuario/Downloads');
        console.log('   4. /home/usuario/Videos');
        console.log('');

        const novaPasta = await pergunta('🎯 Digite o caminho da nova pasta de vídeos: ');

        if (!novaPasta.trim()) {
            console.log('❌ Caminho não pode estar vazio');
            process.exit(1);
        }

        // Verifica se a pasta existe
        const caminhoCompleto = path.resolve(novaPasta);
        if (!fs.existsSync(caminhoCompleto)) {
            console.log(`⚠️  A pasta ${caminhoCompleto} não existe.`);
            const criar = await pergunta('Deseja criar a pasta? (s/n): ');
            
            if (criar.toLowerCase() === 's' || criar.toLowerCase() === 'sim') {
                fs.mkdirSync(caminhoCompleto, { recursive: true });
                console.log('✅ Pasta criada com sucesso!');
            } else {
                console.log('❌ Operação cancelada');
                process.exit(1);
            }
        }

        // Atualiza o arquivo .env
        let novoEnvContent;
        if (match) {
            // Substitui a linha existente
            novoEnvContent = envContent.replace(/PASTA_VIDEOS=.+/, `PASTA_VIDEOS=${novaPasta}`);
        } else {
            // Adiciona nova configuração
            novoEnvContent = envContent + `\n# Configuração da pasta de vídeos\nPASTA_VIDEOS=${novaPasta}\n`;
        }

        fs.writeFileSync('.env', novoEnvContent);

        console.log('');
        console.log('🎉 CONFIGURAÇÃO ATUALIZADA!');
        console.log('===========================');
        console.log(`📁 Nova pasta: ${novaPasta}`);
        console.log(`📂 Caminho completo: ${caminhoCompleto}`);
        console.log('');
        console.log('🚀 Agora você pode:');
        console.log('   1. Colocar seus vídeos MP4 na pasta');
        console.log('   2. Executar: node transcriber.js');
        console.log('   3. Aguardar as transcrições serem geradas automaticamente');
        console.log('');

        // Conta quantos vídeos já existem na pasta
        try {
            const arquivos = fs.readdirSync(caminhoCompleto);
            const mp4s = arquivos.filter(arquivo => arquivo.toLowerCase().endsWith('.mp4'));
            
            if (mp4s.length > 0) {
                console.log(`🎬 Encontrados ${mp4s.length} vídeos MP4 na pasta:`);
                mp4s.forEach((video, index) => {
                    console.log(`   ${index + 1}. ${video}`);
                });
                console.log('');
                console.log('💡 Execute "node transcriber.js" para processá-los!');
            } else {
                console.log('📂 A pasta está vazia. Adicione alguns vídeos MP4 para começar!');
            }
        } catch (error) {
            // Ignora erros de leitura da pasta
        }

    } catch (error) {
        console.error('❌ Erro:', error.message);
    } finally {
        rl.close();
    }
}

// Executa apenas se este arquivo for executado diretamente
if (require.main === module) {
    main();
} 