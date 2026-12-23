export const entityLabels = {
  ru: {
    title: 'Сущности', subtitle: 'Справочник игровых существ и их Entity ID', readOnly: 'Только просмотр',
    info: 'Данные из игрового справочника, настроек Battle Pass и чёрных списков спавнера/киллера. Это не полный реестр активных сущностей; наличие ID в настройке не подтверждает возможность призыва.',
    categories: { dragons: 'Драконы', bosses: 'Боссы', mobs: 'Мобы', other: 'Прочее' },
    search: 'Поиск по названию, моду или Entity ID', shown: 'Показано', empty: 'Сущности не найдены.',
    mod: 'Мод / игра', source: 'Источник ID', unknown: 'Неизвестно', noStats: 'Характеристики и лут — нет проверенных данных.',
    rankUnknown: 'Без ранга', tierUnknown: 'Без редкости',
    sources: { spawnerBlacklist: 'Чёрный список · cae_spawners_gameplay.cfg', battlePass: 'Настройки Battle Pass' },
    refInfo: 'Названия для удобства поиска; точные идентификаторы сохранены без изменений.'
  },
  en: {
    title: 'Entities', subtitle: 'Game entity reference and exact IDs', readOnly: 'Read only',
    info: 'Data from the in-game compendium, Battle Pass settings and spawner/killer blacklists. This is not a complete live entity registry; an ID in a config does not confirm spawn availability.',
    categories: { dragons: 'Dragons', bosses: 'Bosses', mobs: 'Mobs', other: 'Other' },
    search: 'Search name, mod or Entity ID', shown: 'Showing', empty: 'No matching entities.',
    mod: 'Mod / game', source: 'ID source', unknown: 'Unknown', noStats: 'Stats and loot — no verified data.',
    rankUnknown: 'Unranked', tierUnknown: 'Unknown rarity',
    sources: { spawnerBlacklist: 'Blacklist · cae_spawners_gameplay.cfg', battlePass: 'Battle Pass settings' },
    refInfo: 'Names are descriptive labels for search; the exact identifiers are unchanged.'
  }
} as const;
