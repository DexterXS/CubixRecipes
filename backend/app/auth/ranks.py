"""Role catalogue and immutable defaults. IDs preserve the old database values."""
RANKS = {
    'default':'Игрок', 'helper':'Хелпер', 'junior_moderator':'Мл. модератор',
    'moderator':'Модератор', 'senior_moderator':'Ст. модератор',
    'junior_admin':'Мл. админ', 'admin':'Админ', 'senior_admin':'Ст. админ',
    'deputy_manager':'Ст. админ · Зам. управляющего', 'manager':'Ст. админ · Управляющий',
}
TABS = {
    'nicks':'Ники', 'editor':'Крафты', 'machines':'Механизмы', 'itemdb':'База предметов', 'entities':'Сущности',
    'bestiary':'Бестиарий', 'commands':'Команды', 'staff':'Управление персоналом',
    'recipe':'Черновики', 'auctions':'Аукционы', 'tasks':'Задачи',
    'cloud':'Файлы', 'technical':'Техраздел',
}
GROUPS = {
    'nicks':{'nicks:export':'Выгружать полный список ников в TXT'},
    'editor':{'templates:create':'Предлагать крафты (личные черновики)', 'recipes:edit':'Редактировать рецепты', 'files:add':'Сохранять в файлы','nei-favorites:manage':'Личный избранный NEI'},
    'machines':{'machines:edit':'Создавать и редактировать механизмы и рецепты'},
    'itemdb':{'resources:edit':'Редактировать свойства и этапы', 'prices:manage':'Управлять ценами','archive:intelligence:read':'Читать общий архив Item Intelligence','archive:intelligence:edit':'Изменять общий архив Item Intelligence'},
    'entities':{},
    'bestiary':{'bestiary:edit':'Редактировать личные книги'},
    'commands':{'commands:edit':'Редактировать справочник'},
    'staff':{'staff:request':'Отправлять заявки','staff:manage':'Управлять сотрудниками своего сервера','staff:discipline':'Выговоры и устники','staff:days':'Изменять дни','staff:balance':'Изменять баланс','staff:logs':'Редактировать журнал','staff:promote':'Повышать / снимать','staff:review':'Рассматривать заявки'},
    'recipe':{'templates:create':'Создавать / менять свои предложения','templates:view-all':'Смотреть чужие черновики','templates:edit':'Удалять чужие черновики','files:download':'Экспортировать .zs'},
    'auctions':{'auctions:edit':'Редактировать план аукционов'},
    'tasks':{'tasks:manage':'Редактировать задачи'},
    'cloud':{'files:download':'Скачивать файлы','files:manage':'Загружать, переименовывать и удалять'},
    'technical':{'mod-icons:manage':'Иконки и источники каталога','settings:manage':'Настройки проекта','debug:manage':'Диагностика и логи','mcp:use':'Ключи MCP'},
}
# Root is a separate immutable identity, not an ordinary game rank.
ROOT_ONLY={'roles:manage'}
ALL = {'view', *ROOT_ONLY, *('tab:'+t for t in TABS), *(p for g in GROUPS.values() for p in g)}
EDITABLE=ALL-ROOT_ONLY-{'view'}
BASIC={'view','tab:editor','tab:itemdb','tab:entities'}
STAFF=BASIC|{'tab:staff','staff:request'}
DRAFT=STAFF|{'tab:recipe','tab:bestiary','tab:commands','templates:create','bestiary:edit','nei-favorites:manage','mcp:use','tab:technical'}
ADMIN=ALL-ROOT_ONLY-{'tab:nicks','nicks:export','archive:intelligence:read','archive:intelligence:edit'}  # opt-in, even for existing admin ranks
DEFAULTS={
    'default':BASIC, 'helper':STAFF, 'junior_moderator':DRAFT,
    'moderator':DRAFT, 'senior_moderator':DRAFT,
    'junior_admin':DRAFT, 'admin':ADMIN, 'senior_admin':ADMIN,
    'deputy_manager':ADMIN, 'manager':ADMIN,
}
def effective_permissions(role,configured=None):
    raw=permissions_for(role,configured)
    relevant={p:{'tab:'+tab for tab,group in GROUPS.items() if p in group} for p in EDITABLE if not p.startswith('tab:')}
    return {p for p in raw if not relevant.get(p) or raw & relevant[p]}

def permissions_for(role, configured=None):
    if role not in RANKS: return set()
    raw = set(configured) if configured is not None else set(DEFAULTS[role])
    return {'view'} | (raw & EDITABLE)
