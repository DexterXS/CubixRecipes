"""Private staff shop quotes; read the installed, server-scoped Cubix rule table only.

No market inference, no Crystals conversion, no pending local price proposals,
no commands, and no mutations of the Minecraft catalog.
"""
from decimal import Decimal, InvalidOperation
from app.items.item_catalog import build_item_raw
from app.mcp.costs import PriceLookup, canonical_nbt
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.services.item_price_store import ItemPriceStore

ITEM_KINDS = frozenset({'manual','nei','kitstart','battlepass','premium','premium_plus'})
SERVICE_KINDS = frozenset({'kitstart','battlepass','premium','premium_plus'})
SERVER_BY_MEMBER = {'HiTech':'hitech','HiTech-Mobile':'hitech-mobile'}
MAX_PRICE_DC = 1_000_000_000_000
# Existing Cubix resource intelligence uses this marker for forbidden sales,
# not a genuine price; do not make a manually priced NEI shop entry for it.
RESTRICTED_CUBIX = Decimal('999999')


def decimal_amount(value):
    if type(value) not in (int,float):
        raise ValueError('Цена должна быть числом')
    try:
        number=Decimal(str(value))
    except (ValueError,InvalidOperation):
        raise ValueError('Некорректная цена') from None
    if not number.is_finite() or not 0<number<=MAX_PRICE_DC:
        raise ValueError('Некорректная цена')
    return number


def stack_identity(raw):
    if not isinstance(raw,str) or not 0<len(raw)<=1800:
        raise ValueError('Выберите точный предмет из NEI')
    m=ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not m:
        raise ValueError('Выберите точный предмет из NEI')
    registry,meta,nbt,count=m.groups()
    if registry.startswith(('ore:','liquid:')) or meta is not None and (not meta.isdigit() or int(meta)>=32767) or count not in (None,'1'):
        raise ValueError('Выберите точный предмет NEI без wildcard и количества')
    if nbt is not None and (not nbt.strip().startswith('{') or not nbt.strip().endswith('}')):
        raise ValueError('NBT предмета не является точным тегом')
    return registry,int(meta or 0),canonical_nbt(nbt)


def quote(context,raw):
    server_id=getattr(context,'server_id',None)
    if server_id not in SERVER_BY_MEMBER.values():
        raise ValueError('Выберите HiTech или HiTech-Mobile')
    identity=stack_identity(raw)
    matches=[]
    for entry in getattr(context.item_catalog_service,'entries',[]):
        if entry.canonical_key!=identity[0] or entry.meta!=identity[1]:
            continue
        candidate=entry.raw or build_item_raw(entry.canonical_key,entry.meta,entry.nbt_raw)
        try:
            if stack_identity(candidate)==identity:
                matches.append((entry,candidate))
        except ValueError:
            continue
    if not matches:
        raise ValueError('Предмет с таким ID, meta и NBT отсутствует в текущем каталоге NEI')
    names={str(entry.display_ru or entry.display_en).strip() for entry,_ in matches}
    if len(names)!=1 or not next(iter(names)):
        raise ValueError('Не удаётся однозначно определить название предмета NEI')
    entry,canonical_raw=matches[0]
    snapshot=ItemPriceStore(context.admin_data_dir).read()
    # The installed minimum-price table has an established Cubix currency
    # (PriceLookup.recipe_cost.currency='куб'); never use auction/crystal
    # prices, forecasts from recipes or pending manual price proposals.
    price=PriceLookup(snapshot).match(canonical_raw)
    out={'raw':canonical_raw,'name':next(iter(names)),'registry_name':entry.canonical_key,'meta':entry.meta,
         'nbt':entry.nbt_raw,'server_id':server_id,'cubix_price':None,'price_dc':None,
         'price_revision':snapshot['revision'],'price_updated_at':snapshot['updated_at'],
         'status':'unknown','reason':'Нет подтверждённой цены в активной таблице Cubix. Укажите цену DC вручную.'}
    if price['status']=='exact':
        n=Decimal(str(price['unit_price']))
        if n>=RESTRICTED_CUBIX:
            return {**out,'status':'restricted','reason':'Продажа запрещена серверным маркером минимальной цены.'}
        dc=n/Decimal(2)
        return {**out,'status':'exact','reason':None,'cubix_price':float(n),'price_dc':float(dc)}
    if price['status']=='ambiguous':
        candidates=price.get('candidate_prices',[])
        if any(Decimal(str(v))>=RESTRICTED_CUBIX for v in candidates):
            return {**out,'status':'restricted','reason':'Среди равнозначных правил есть запрещающий продажу маркер.'}
        return {**out,'status':'ambiguous','reason':'Несколько несовместимых правил Cubix. Укажите DC вручную.'}
    return out


def price_for_item(payload,q=None):
    """Validate persisted price; q must have been recomputed from server catalog."""
    supplied=decimal_amount(payload.get('price'))
    source=payload.get('price_source','manual')
    if q is None:
        if source!='manual' or supplied!=supplied.to_integral_value():
            raise ValueError('Ручная цена DC должна быть целым положительным числом')
        return int(supplied),'manual'
    if q['status']=='restricted':
        raise ValueError(q['reason'])
    if q['status']=='exact':
        # Re-read current rules at save and compare the price shown in UI.
        # If rules changed, require user re-quote; never silently charge a new value.
        wanted=Decimal(str(q['price_dc']))
        if source!='cubix' or supplied!=wanted:
            raise ValueError('Цена Cubix обновилась или не совпадает. Повторите выбор предмета NEI.')
        return int(wanted) if wanted==wanted.to_integral_value() else float(wanted),'cubix'
    if source!='manual' or supplied!=supplied.to_integral_value():
        raise ValueError('Нет точной цены Cubix; введите целую цену DC вручную')
    return int(supplied),'manual'


def purchase_cost(item,quantity,member_server):
    if type(quantity) is not int or not 1<=quantity<=64:
        raise ValueError('Укажите количество от 1 до 64')
    if item.get('kind') in SERVICE_KINDS and quantity!=1:
        raise ValueError('Услугу или набор заказывают по одной заявке')
    if item.get('server_id') and item['server_id']!=SERVER_BY_MEMBER.get(member_server):
        raise ValueError('Предмет доступен только на сервере его каталога')
    total=decimal_amount(item.get('price'))*quantity
    if total!=total.to_integral_value():
        raise ValueError('Итоговая сумма DC должна быть целой; выберите кратное количество без округления')
    if total>MAX_PRICE_DC:
        raise ValueError('Сумма заявки слишком большая')
    return int(total)
