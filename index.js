import {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  ChannelType,
  Events
} from "discord.js";
import dotenv from "dotenv";
dotenv.config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

// ---------------- Configuração ----------------
const config = {
  ticketCategoryId: null,
  denunciaCategoryId: null,
  logChannelId: null,
  staffRoleId: null,
  backupChannelId: null
};

const ticketsAbertos = new Map();
const ultimaFinalizacao = new Map(); // chave: canal.id, valor: timestamp da última finalização
let painelMessageId;

// ---------------- Bot pronto ----------------
client.once(Events.ClientReady, () => {
  console.log(`✅ Bot online como ${client.user.tag}`);
});

// ---------------- Comandos ----------------
client.on(Events.MessageCreate, async message => {
  if (!message.guild) return;

  // -------- !painelconfig --------
  if (message.content === "!painelconfig") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator))
      return message.reply({ content: "❌ Apenas administradores podem usar este comando.", ephemeral: true });

    const embedConfig = new EmbedBuilder()
      .setTitle("⚙️ Painel de Configuração do Sistema")
      .setDescription("Selecione cada item abaixo para configurar o bot no seu servidor:\n\n🟢 Categoria de Ticket\n🔴 Categoria de Denúncia\n📜 Canal de Log\n👮 Cargo de Staff\n💾 Canal de Backup")
      .setColor("#FFA500")
      .setFooter({ text: "Clique nos menus abaixo para configurar" });

    const categoriasMenu = new StringSelectMenuBuilder()
      .setCustomId("select_categoria")
      .setPlaceholder("🟢 Categoria de Tickets")
      .addOptions(
        message.guild.channels.cache
          .filter(c => c.type === ChannelType.GuildCategory)
          .map(c => ({ label: c.name, value: c.id, emoji: "🟢" }))
      );

    const denunciasMenu = new StringSelectMenuBuilder()
      .setCustomId("select_denuncia")
      .setPlaceholder("🔴 Categoria de Denúncias")
      .addOptions(
        message.guild.channels.cache
          .filter(c => c.type === ChannelType.GuildCategory)
          .map(c => ({ label: c.name, value: c.id, emoji: "🔴" }))
      );

    const logMenu = new StringSelectMenuBuilder()
      .setCustomId("select_log")
      .setPlaceholder("📜 Canal de Log")
      .addOptions(
        message.guild.channels.cache
          .filter(c => c.type === ChannelType.GuildText)
          .map(c => ({ label: c.name, value: c.id, emoji: "📜" }))
      );

    const staffMenu = new RoleSelectMenuBuilder()
      .setCustomId("select_staff")
      .setPlaceholder("👮 Cargo de Staff");

    const backupMenu = new StringSelectMenuBuilder()
      .setCustomId("select_backup")
      .setPlaceholder("💾 Canal de Backup")
      .addOptions(
        message.guild.channels.cache
          .filter(c => c.type === ChannelType.GuildText)
          .map(c => ({ label: c.name, value: c.id, emoji: "💾" }))
      );

    await message.channel.send({
      embeds: [embedConfig],
      components: [
        new ActionRowBuilder().addComponents(categoriasMenu),
        new ActionRowBuilder().addComponents(denunciasMenu),
        new ActionRowBuilder().addComponents(logMenu),
        new ActionRowBuilder().addComponents(staffMenu),
        new ActionRowBuilder().addComponents(backupMenu)
      ]
    });
  }

  // -------- !painel --------
  if (message.content === "!painel") {
    if (!config.ticketCategoryId || !config.denunciaCategoryId || !config.staffRoleId || !config.backupChannelId)
      return message.reply({ content: "❌ Servidor não configurado. Use !painelconfig primeiro.", ephemeral: true });

    if (message.author.id !== message.guild.ownerId &&
        !message.member.roles.cache.has(config.staffRoleId))
      return message.reply({ content: "❌ Apenas o dono ou staff podem usar este comando.", ephemeral: true });

    const embedPainel = new EmbedBuilder()
      .setTitle("🌾 Sistema de Tickets")
      .setDescription("Escolha abaixo uma opção para abrir um Ticket de Farm ou uma Denúncia.\n\n💡 **Dica:** Use apenas um ticket ou denúncia por vez.")
      .setColor("#00BFFF")
      .setThumbnail("https://cdn.discordapp.com/attachments/523698233990709248/1427534404149837906/image.png?ex=68ef3684&is=68ede504&hm=71f3c340554786ad044c375f7f9fcc55ee19784127d2eaef76753443054e8b5d&")
      .setFooter({ text: "FarmBot | Suporte rápido" })
      .setTimestamp();

    const select = new StringSelectMenuBuilder()
      .setCustomId("painel_select")
      .setPlaceholder("🎯 Selecione uma opção...")
      .addOptions([
        { label: "Abrir Ticket de Farm", description: "Envie farm para registro", value: "ticket", emoji: "🎟️" },
        { label: "Abrir Denúncia", description: "Reporte irregularidades", value: "denuncia", emoji: "🚨" }
      ]);

    const painelMsg = await message.channel.send({
      embeds: [embedPainel],
      components: [new ActionRowBuilder().addComponents(select)]
    });

    painelMessageId = painelMsg.id;
  }
});

// ---------------- Interações ----------------
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.guild) return;
  const guild = interaction.guild;
  const member = interaction.member;
  const user = interaction.user;
  const canal = interaction.channel;

  // -------- Configuração --------
  if (interaction.isStringSelectMenu()) {
    if (interaction.customId === "select_categoria") {
      config.ticketCategoryId = interaction.values[0];
      return interaction.reply({ content: `✅ Categoria de Ticket definida!`, ephemeral: true });
    }
    if (interaction.customId === "select_denuncia") {
      config.denunciaCategoryId = interaction.values[0];
      return interaction.reply({ content: `✅ Categoria de Denúncia definida!`, ephemeral: true });
    }
    if (interaction.customId === "select_log") {
      config.logChannelId = interaction.values[0];
      return interaction.reply({ content: `✅ Canal de Log definido!`, ephemeral: true });
    }
    if (interaction.customId === "select_backup") {
      config.backupChannelId = interaction.values[0];
      return interaction.reply({ content: `✅ Canal de Backup definido!`, ephemeral: true });
    }
  }

  if (interaction.isRoleSelectMenu() && interaction.customId === "select_staff") {
    config.staffRoleId = interaction.roles.first().id;
    return interaction.reply({ content: `✅ Cargo de Staff definido!`, ephemeral: true });
  }

  // -------- Painel de tickets --------
  if (interaction.isStringSelectMenu() && interaction.customId === "painel_select") {
    const tipo = interaction.values[0];

    const ticketAberto = ticketsAbertos.has(`${user.id}_ticket`) && guild.channels.cache.has(ticketsAbertos.get(`${user.id}_ticket`));
    const denunciaAberta = ticketsAbertos.has(`${user.id}_denuncia`) && guild.channels.cache.has(ticketsAbertos.get(`${user.id}_denuncia`));

    if ((tipo === "ticket" && ticketAberto) || (tipo === "denuncia" && denunciaAberta)) {
      return interaction.reply({ content: `❌ Você já tem um ${tipo} aberto!`, ephemeral: true });
    }

    const prefixo = tipo === "ticket" ? "🎟️│" : "🚨│";
    const categoriaId = tipo === "ticket" ? config.ticketCategoryId : config.denunciaCategoryId;

    const novoCanal = await guild.channels.create({
      name: `${prefixo}${member.displayName}`,
      type: ChannelType.GuildText,
      parent: categoriaId,
      permissionOverwrites: [
        { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.ReadMessageHistory] },
        { id: config.staffRoleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.ReadMessageHistory] }
      ]
    });

    ticketsAbertos.set(`${user.id}_${tipo}`, novoCanal.id);

    const botoes = new ActionRowBuilder();
    botoes.addComponents(
      new ButtonBuilder().setCustomId("fechar_ticket").setLabel("🔒 Fechar Ticket").setStyle(ButtonStyle.Danger)
    );
    if (tipo === "ticket") {
      botoes.addComponents(
        new ButtonBuilder().setCustomId("entregar_farm").setLabel("🌾 Entregar Farm").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("finalizar_farm").setLabel("🏁 Finalizar Farm").setStyle(ButtonStyle.Primary)
      );
    }

    const embedCanal = new EmbedBuilder()
      .setTitle(`🎫 Novo ${tipo.charAt(0).toUpperCase() + tipo.slice(1)}`)
      .setDescription(`Olá <@${user.id}>, a equipe de suporte responderá em breve.`)
      .setColor(tipo === "ticket" ? "#00BFFF" : "#FF4500")
      .setTimestamp()
      .setFooter({ text: `FarmBot • Canal: ${novoCanal.name}` });

    await novoCanal.send({ content: `<@&${config.staffRoleId}>`, embeds: [embedCanal], components: [botoes] });

    // Reset do painel
    let painelMessage;
    try {
      painelMessage = await interaction.channel.messages.fetch(painelMessageId);
    } catch { painelMessage = null; }

    if (painelMessage && painelMessage.edit) {
      const novoMenu = new StringSelectMenuBuilder()
        .setCustomId("painel_select")
        .setPlaceholder("🎯 Selecione uma opção...")
        .addOptions([
          { label: "Abrir Ticket de Farm", description: "Envie farm para registro", value: "ticket", emoji: "🎟️" },
          { label: "Abrir Denúncia", description: "Reporte irregularidades", value: "denuncia", emoji: "🚨" }
        ]);
      const row = new ActionRowBuilder().addComponents(novoMenu);
      await painelMessage.edit({ components: [row] }).catch(() => {});
    }

    return interaction.reply({ content: `✅ Seu ${tipo} foi criado: ${novoCanal}`, ephemeral: true });
  }

  // ---------------- Botões ----------------
  if (interaction.isButton()) {
    // Fechar ticket
    if (interaction.customId === "fechar_ticket") {
      if (!member.roles.cache.has(config.staffRoleId)) {
        return interaction.reply({ content: "❌ Sem permissão.", ephemeral: true });
      }

      for (let [key, id] of ticketsAbertos.entries()) {
        if (id === canal.id) ticketsAbertos.delete(key);
      }

      if (config.logChannelId) {
        const logChannel = guild.channels.cache.get(config.logChannelId);
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle("🔒 Ticket fechado")
            .setDescription(`O ticket <#${canal.id}> foi fechado por ${user}`)
            .setColor("#FF4500")
            .setTimestamp();
          logChannel.send({ embeds: [embed] }).catch(() => {});
        }
      }

      await interaction.reply({ content: "🔒 Ticket será fechado em 5 segundos...", ephemeral: true });
      setTimeout(() => canal.delete().catch(() => {}), 5000);
    }

    // Entregar farm
    if (interaction.customId === "entregar_farm") {
      await interaction.reply({ content: "🌾 Digite a quantidade no chat:", ephemeral: true });

      const filter = m => m.author.id === interaction.user.id;
      const collectedQuant = await canal.awaitMessages({ filter, max: 1, time: 60000 }).catch(() => null);
      if (!collectedQuant || collectedQuant.size === 0) return canal.send({ content: "❌ Nenhuma quantidade recebida." });

      const quantidadeMsg = collectedQuant.first();
      const quantidade = quantidadeMsg.content;
      quantidadeMsg.delete().catch(() => {});

      await interaction.followUp({ content: "📸 Agora envie a imagem do print:", ephemeral: true });

      const filterImg = m => m.author.id === interaction.user.id && m.attachments.size > 0;
      const collectedImg = await canal.awaitMessages({ filter: filterImg, max: 1, time: 60000 }).catch(() => null);
      if (!collectedImg || collectedImg.size === 0) return canal.send({ content: "❌ Nenhuma imagem recebida." });

      const messageImg = collectedImg.first();
      const attachment = messageImg.attachments.first();
      if (!attachment) return canal.send({ content: "❌ Nenhuma imagem encontrada." });

      const backupChannel = guild.channels.cache.get(config.backupChannelId);
      if (!backupChannel) return canal.send({ content: "❌ Canal de backup não encontrado." });
      const backupMsg = await backupChannel.send({ files: [attachment.url] });
      const backupImageUrl = backupMsg.attachments.first().url;

      messageImg.delete().catch(() => {});

      const embedEntrega = new EmbedBuilder()
        .setTitle("🌾 Entrega de Farm Registrada")
        .setColor("#32CD32")
        .addFields(
          { name: "👤 Nome", value: member.displayName, inline: true },
          { name: "📦 Quantidade", value: quantidade, inline: true },
          { name: "🕒 Data", value: `<t:${Math.floor(Date.now()/1000)}:F>`, inline: true }
        )
        .setImage(backupImageUrl)
        .setFooter({ text: `FarmBot • Canal: ${canal.name}` });

      await canal.send({ embeds: [embedEntrega] });
      if (config.logChannelId) {
        const logChannel = guild.channels.cache.get(config.logChannelId);
        logChannel?.send({ embeds: [embedEntrega] });
      }
    }

    // Finalizar farm
    if (interaction.customId === "finalizar_farm") {
      if (!member.roles.cache.has(config.staffRoleId)) {
        return interaction.reply({ content: "❌ Sem permissão.", ephemeral: true });
      }

      const ultimaData = ultimaFinalizacao.get(canal.id) || 0;
      let total = 0;
      const messages = await canal.messages.fetch({ limit: 100 });
      messages.forEach(msg => {
        if (msg.createdTimestamp > ultimaData && msg.embeds.length > 0) {
          const embed = msg.embeds[0];
          if (embed.fields) {
            const quantidadeField = embed.fields.find(f => f.name.includes("Quantidade"));
            if (quantidadeField) total += parseInt(quantidadeField.value);
          }
        }
      });

      ultimaFinalizacao.set(canal.id, Date.now());

      const embedTotal = new EmbedBuilder()
        .setTitle("🏁 Total de Farm Finalizado")
        .setDescription(`O total de farm desde a última finalização é: **${total}**`)
        .setColor("#FFD700")
        .setTimestamp()
        .setFooter({ text: `FarmBot • Canal: ${canal.name}` });

      await interaction.reply({ embeds: [embedTotal] });
    }
  }
});

client.login(process.env.TOKEN);
