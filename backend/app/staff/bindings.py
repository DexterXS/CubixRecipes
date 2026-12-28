"""Cross-server staff identity projection; never merges server employment records."""
from collections import defaultdict

SERVER_NAMES = {'hitech': 'HiTech', 'hitech-mobile': 'HiTech-Mobile'}


def nickname(value):
    return str(value or '').strip().casefold()


def email(value):
    return str(value or '').strip().lower()


def claims_for(user):
    """Only trusted server-authenticated claims, never submitted client input."""
    result = list(user.get('_staff_verified_identities') or ())
    ident = user.get('identity') or {}
    if ident.get('status') == 'verified':
        result.append({'email': user.get('email'), 'nickname': ident.get('nickname'), 'server': ident.get('server')})
    return result


class BindingIndex:
    def __init__(self, state, claims=()):
        self.state = state
        self.groups = defaultdict(list)
        self.raw_owners = defaultdict(set)
        self.verified_owners = defaultdict(set)
        self.verified = defaultdict(set)
        self.verified_groups = defaultdict(set)
        self.unlinked = set(state.get('unlinked_nicks', ()))
        for p in state['members'].values():
            key = nickname(p['nick'])
            self.groups[key].append(p)
            owner = email(p.get('email'))
            if owner:
                self.raw_owners[p['server'], owner].add(key)
        for claim in claims:
            key, owner = nickname(claim.get('nickname')), email(claim.get('email'))
            server = SERVER_NAMES.get(claim.get('server'))
            if key and owner and server:
                self.verified[server, key].add(owner)
                self.verified_groups[key].add(owner)
                self.verified_owners[server, owner].add(key)
        self._conflicts = {}
        self._candidates = {}
        for key, group in self.groups.items():
            direct = {email(p.get('email')) for p in group if email(p.get('email'))}
            all_owners = direct | self.verified_groups[key]
            if len(all_owners) > 1:
                self._conflicts[key] = 'У одинакового ника разные привязанные или подтверждённые аккаунты. Автоматическое объединение отключено.'
            elif len(direct) == 1 and key not in self.unlinked:
                candidate = next(iter(direct))
                if any(self.occupied(p, candidate) for p in group):
                    self._conflicts[key] = 'Почта уже используется другим ником на одном из серверов. Автоматическое объединение отключено.'
                else:
                    self._candidates[key] = candidate

    def occupied(self, member, owner, *, include_verified=True):
        """One account per server remains enforced; cross-server aliases remain possible."""
        if not owner:
            return False
        key = nickname(member['nick'])
        owners = self.raw_owners[member['server'], owner]
        verified = self.verified_owners[member['server'], owner] if include_verified else set()
        return bool((owners | verified) - {key})

    def group(self, member):
        return self.groups[nickname(member['nick'])]

    def conflict(self, member):
        return self._conflicts.get(nickname(member['nick']), '')

    def effective(self, member):
        """Returns (email, source), retaining original explicit local links in conflicts."""
        key = nickname(member['nick'])
        owner = email(member.get('email'))
        if owner:
            return owner, 'explicit'
        if key in self.unlinked or member.get('binding_excluded'):
            return '', 'unlinked'
        if candidate := self._candidates.get(key):
            return candidate, 'shared'
        verified = self.verified[member['server'], key]
        if len(verified) == 1:
            owner = next(iter(verified))
            if not self.occupied(member, owner, include_verified=False):
                return owner, 'verified'
        return '', 'none'
