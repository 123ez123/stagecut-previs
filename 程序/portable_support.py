"""有证据表明演员把容器放到支承面时，为后镜使用同一落点。"""
import math
import re


def only(values):
    values = list(values)
    return values[0] if len(values) == 1 else None


def resting_offset(item, surface, pose):
    # 沿演员的朝向向前半个物宽寻找落点。把物体的底面夹进支承面，支持旋转过的桌子。
    angle = math.radians(surface.get('yaw', 0))
    yaw = math.radians(pose[2])
    size = item.get('scale', 1)
    reach = max(item['w'], item['d']) * size / 2
    x = pose[0] + math.sin(yaw) * reach - surface['x']
    z = pose[1] + math.cos(yaw) * reach - surface['z']
    c, s = math.cos(angle), math.sin(angle)
    u, v = x*c-z*s, x*s+z*c
    rot = math.radians(item.get('yaw', 0)-surface.get('yaw', 0))
    a, b = abs(math.cos(rot)), abs(math.sin(rot))
    sx = (surface['w']*surface.get('scale', 1) - size*(item['w']*a+item['d']*b))/2
    sz = (surface['d']*surface.get('scale', 1) - size*(item['w']*b+item['d']*a))/2
    if min(sx, sz) < 0 or math.hypot(max(0,abs(u)-sx),max(0,abs(v)-sz)) > .75:
        return None
    u, v = max(-sx,min(sx,u)), max(-sz,min(sz,v))
    return [surface['x']+u*c+v*s-item['x'], surface.get('y',0)+surface['h']*surface.get('scale',1)-item.get('y',0), surface['z']-u*s+v*c-item['z']]


def adjacent_cards(shots):
    # 分批预览可能缺镜，只允许同一组编号连续的三张导演卡。
    ids = [shot.get('directorCard', {}).get('id') or '' for shot in shots]
    if not all(re.fullmatch(r'[^0-9][0-9]+', value) for value in ids):
        return False
    return len({value[0] for value in ids}) == 1 and all(
        int(b[1:]) == int(a[1:]) + 1 for a, b in zip(ids, ids[1:]))


def layout_authored(shots, ids):
    for shot in shots:
        if shot.get('repairLocks', {}).get('acting') or shot.get('takeWindows'):
            return True
        for field in ('fixtureKeys', 'fixtureVisibility'):
            if any(key in shot.get(field, {}) for key in ids):
                return True
    return False


def kept_in_hand(nxt, holder, receiver):
    card = nxt['directorCard']
    if card.get('screen', {}).get('actor') != holder:
        return False
    # 同一句必须点名演员和容器，并由该演员继续承托。仅凭“手”或道具名不能改变原场面。
    holding = (re.escape(holder) + r'(?:的手|仍|还|继续|正|稳稳|一直|用手|单手|双手)*'
               + r'[托捧扶持](?:住|稳|着|起|在|紧|好)')
    name = re.escape(receiver)
    # “甲托稳检测仪”和“检测仪由甲托稳”有明确宾语；“甲托稳盒子，看向检测仪”没有。
    evidence = re.compile(holding + r'(?:手中的|手里的|这只|这个|那只|那个)?' + name
                          + '|' + name + r'[^。；！？]{0,8}由' + holding)
    passages = [nxt.get('exit', ''), nxt.get('rhythm', {}).get('carry', ''), card.get('blocking', ''),
                card.get('previs', {}).get('checks', {}).get('blocking', '')]
    clauses = [clause for passage in passages for clause in re.split(r'[。；！？;]', passage)]
    if any(receiver in clause and re.search(r'放回|放下|搁下|脱手|不再托|无人承托', clause) for clause in clauses):
        return False
    return any(evidence.search(clause) for clause in clauses)


def held_transfer_distance(nxt, actor, source, receiver, fps):
    part = nxt.get('prop') or {}
    if not part.get('name') or part['name'] in (source, receiver):
        return None
    if part.get('fromActor') != actor or part.get('toActor') != actor:
        return None
    if any(part.get(k) for k in ('manualPlacement', 'restOn', 'airMotion', 'offscreen')):
        return None
    contact = [e for e in nxt.get('events', []) if e['kind'] in ('取物', '放下', '滑动')]
    if [(e['kind'], e['target']) for e in contact] != [('取物', source), ('放下', receiver)]:
        return None
    take, put = contact
    if not take['at'] < put['at'] or bool(take.get('forProp')) != bool(put.get('forProp')):
        return None
    frames = nxt['frames']
    if abs(take['at'] - part.get('at', -1)) * frames > 1:
        return None
    motion = only(m for m in nxt['directorCard'].get('previs', {}).get('motions', [])
                  if m.get('distanceM', 0) > 0)
    if not motion or motion.get('object') != part['name'] or motion.get('mode') != '现实':
        return None
    # 导演动作表的起止时刻也应对应这两次接触，容许量化到整帧的误差。
    start, duration = motion.get('startSeconds'), motion.get('durationSeconds')
    if start is None or duration is None or not fps:
        return None
    if abs(start * fps - take['at'] * frames) > 1 or abs((start + duration) * fps - put['at'] * frames) > 1:
        return None
    return motion['distanceM']


def support_hand(role, action):
    if role.get('profile') != '人' or role.get('float') or role.get('model') or role.get('silhouette'):
        return None
    if any(action.get(k) for k in ('rideOn', 'teleport', 'mount', 'dismount', 'hipPivot', 'bank', 'takeKeys',
                                   'elastic', 'ballForm', 'manualLean', 'gestureKeys')):
        return None
    if action['start'] != action['end']:
        return None
    ground = action.get('groundLevels') or []
    if len(ground) != 2 or ground[0] != ground[1]:
        return None
    lean = action.get('lean') or [0, 0]
    if len(lean) != 2 or lean[0] != lean[1]:
        return None
    # 与 stage.js 的人形白模同一腰高、肩宽和前倾；取物手的对侧作为持续托物手的参考。
    x, z, yaw = action['start']
    height = role['height']
    width, depth = role.get('widthScale', 1), role.get('depthScale', 1)
    side, palm_y, front = .155 * width + .045, .49, .11 * depth + .045
    pitch, yaw = math.radians(lean[0]), math.radians(yaw)
    up = palm_y * math.cos(pitch) - front * math.sin(pitch) + .11 * depth * abs(math.sin(pitch))
    forward = palm_y * math.sin(pitch) + front * math.cos(pitch)
    return (x + height * (side * math.cos(yaw) + forward * math.sin(yaw)), ground[0] + height * up,
            z + height * (-side * math.sin(yaw) + forward * math.cos(yaw)))


def top_center(block):
    return (block['x'], block.get('y', 0) + block['h'] * block.get('scale', 1), block['z'])


def half_bounds(block, basis=0):
    angle = math.radians(block.get('yaw', 0) - basis)
    c, s = abs(math.cos(angle)), abs(math.sin(angle))
    half = block.get('scale', 1) / 2
    return ((block['w'] * c + block['d'] * s) * half, (block['w'] * s + block['d'] * c) * half)


def touches_footprint(goal, receiver, block):
    dx, dz = goal[0] - block['x'], goal[2] - block['z']
    for basis in (receiver.get('yaw', 0), block.get('yaw', 0)):
        angle = math.radians(basis)
        c, s = math.cos(angle), math.sin(angle)
        rx, rz = half_bounds(receiver, basis)
        bx, bz = half_bounds(block, basis)
        if abs(c*dx-s*dz) >= rx+bx or abs(s*dx+c*dz) >= rz+bz:
            return False
    return True


def standing_torsos(project, shot, y):
    # 站立人形在托物高度的躯干截面。前倾时截面随高度前移，不能把容器塞进演员胸腹。
    for action in shot.get('actions', []):
        role = only(r for r in project.get('roles', []) if r['id'] == action['actor'])
        if not role or role.get('profile') != '人' or action['start'] != action['end']:
            continue
        x, z, yaw = action['start']
        ground = (action.get('groundLevels') or [0])[0]
        h = role['height']
        lean = math.radians((action.get('lean') or [0])[0])
        forward = (y - ground) * math.tan(lean)
        yield dict(x=x+math.sin(math.radians(yaw))*forward, y=ground, z=z+math.cos(math.radians(yaw))*forward,
                   yaw=yaw, w=.31*h*role.get('widthScale', 1), h=.72*h,
                   d=.22*h*role.get('depthScale', 1)/max(.1,math.cos(lean)))


def contact_exposed(goal, radius, torsos):
    for body in torsos:
        if not body['y'] <= goal[1] <= top_center(body)[1]:
            continue
        dx, dz = goal[0] - body['x'], goal[2] - body['z']
        yaw = math.radians(body['yaw'])
        c, s = math.cos(yaw), math.sin(yaw)
        side = max(0, abs(c * dx - s * dz) - body['w'] / 2)
        front = max(0, abs(s * dx + c * dz) - body['d'] / 2)
        if math.hypot(side, front) < radius:
            return False
    return True


def clear_of_scenery(goal, receiver, obstacles):
    bottom = goal[1] - receiver['h'] * receiver.get('scale', 1)
    return all(bottom >= top_center(b)[1] or goal[1] <= b.get('y', 0)
               or not touches_footprint(goal, receiver, b) for b in obstacles)


def bind_receiving_container(project, i, item, source_offset, current, actor, blocks):
    shots = project['shots']
    prev, sh, nxt = shots[i-1:i+2]
    receiver = only(b for b in blocks if b['name'] == current.get('name'))
    role = only(r for r in project.get('roles', []) if r['id'] == actor)
    action = only(a for a in nxt.get('actions', []) if a['actor'] == actor)
    if not receiver or not role or not action or current.get('toActor') != actor:
        return
    if any(b.get(k) for b in (item, receiver) for k in ('supportId', 'motionActor', 'whitebox')):
        return
    if layout_authored((prev, sh, nxt), (receiver['id'],)):
        return
    if carried_layout(shots[:i+2], sh['scene'], (receiver['id'],)):
        return
    distance = held_transfer_distance(nxt, actor, item['name'], receiver['name'], project.get('fps'))
    if not distance or not kept_in_hand(nxt, role['name'], receiver['name']):
        return
    hand = support_hand(role, action)
    if hand is None:
        return
    source = tuple(a + b for a, b in zip(top_center(item), source_offset))
    original = top_center(receiver)
    reach = role['height'] * .45
    length = math.dist(source, hand)
    if math.dist(original, hand) <= reach or math.isclose(math.dist(source, original), distance, abs_tol=.01):
        return
    if not (.001 <= length <= reach and 0 < distance <= reach):
        return
    # 只把无法触到的原挂点拉回本镜。沿取物点到托手方向取导演指定距离。
    dx, dy, dz = (b - a for a, b in zip(source, hand))
    height = distance * dy / length
    span = distance * math.hypot(dx, dz) / length
    block_height = receiver['h'] * receiver.get('scale', 1)
    radii = sum(math.hypot(b['w'], b['d']) * b.get('scale', 1) / 2 for b in (item, receiver))
    if span < radii and height < block_height:
        # 两个容器若可能重叠，先给托物的容器留出底高，再用剩余的水平距离对准手位。
        height = block_height + .001
        if height >= distance:
            return
        span = math.sqrt(distance ** 2 - height ** 2)
    if math.hypot(dx, dz) < .001:
        return
    # 相同手距可能有多个落点。优先靠近托手的一侧；如果该方位有墙、立柱等实体，就沿圆弧寻找净空。
    obstacles = [b for b in blocks if b is not item and b is not receiver]
    torsos = list(standing_torsos(project, nxt, source[1] + height))
    # 托物时容器的边缘可以贴身，但顶部中央的接触面要露出躯干，给较短边中央一半留净空。
    contact_radius = min(receiver['w'], receiver['d']) * receiver.get('scale', 1) / 4
    direction = math.atan2(dx, dz)
    angles = sorted(range(-165, 181, 15), key=abs)
    for degrees in angles:
        angle = direction + math.radians(degrees)
        goal = (source[0] + span * math.sin(angle), source[1] + height, source[2] + span * math.cos(angle))
        if (math.dist(goal, hand) <= reach and clear_of_scenery(goal, receiver, obstacles)
                and contact_exposed(goal, contact_radius, torsos)):
            offset = [a - b for a, b in zip(goal, original)]
            nxt.setdefault('fixtureKeys', {})[receiver['id']] = [[0, *offset, 0, 0, 0]]
            return


def carried_layout(shots, scene, ids):
    return any(set(ids).intersection(s.get('fixtureCarry', [])) for s in shots if s['scene'] == scene)


def bind_portable_supports(project):
    sets = {entry['id']: entry for entry in project['sets']}
    shots = project['shots']
    for i in range(1, len(shots) - 1):
        prev, sh, nxt = sequence = shots[i-1:i+2]
        if len({v['scene'] for v in sequence}) != 1 or not adjacent_cards(sequence):
            continue
        old, current = prev.get('prop') or {}, sh.get('prop') or {}
        name, actor = old.get('name'), old.get('toActor')
        if not name or name == current.get('name') or not actor or actor != current.get('fromActor'):
            continue
        if old.get('manualPlacement') or current.get('manualPlacement'):
            continue
        motions = sh['directorCard'].get('previs', {}).get('motions', [])
        if not any(m.get('object') == name and m.get('distanceM', 0) > 0 for m in motions):
            continue
        put = only(e for e in sh.get('events', []) if e['kind'] == '放下')
        take = only(e for e in sh.get('events', []) if e['kind'] == '取物')
        if not put or not take or put['at'] >= take['at'] or put.get('forProp'):
            continue
        if abs(take['at'] - current.get('at', -1)) > 1 / max(1, sh['frames'] - 1):
            continue
        if not any(e['kind'] == '取物' and e['target'] == name for e in nxt.get('events', [])):
            continue
        blocks = sets[sh['scene']].get('blocks', [])
        item = only(b for b in blocks if b['name'] == name)
        support = only(b for b in blocks if b['name'] == put['target'])
        action = only(a for a in sh['actions'] if a['actor'] == actor)
        if not item or not support or item is support or not action:
            continue
        if action.get('rideOn') or action.get('teleport') or math.dist(action['start'][:2], action['end'][:2]) > .05:
            continue
        # 只处理已知的固定站位和固定支承面，保留已有的布景运动和手工落点。
        ids = (item['id'], support['id'])
        if layout_authored(sequence, ids) or carried_layout(shots[:i], sh['scene'], ids):
            continue
        offset = resting_offset(item, support, action['start'])
        if offset is None:
            continue
        # 放下前镜的容器、拿起下一件道具分属两个事件。单镜导出同样继承容器落点。
        take['forProp'] = True
        sh.setdefault('fixtureKeys', {})[item['id']] = [[0, *offset, 0, 0, 0]]
        sh.setdefault('fixtureVisibility', {})[item['id']] = [[put['at'], 1]]
        sh.setdefault('fixtureCarry', []).append(item['id'])
        bind_receiving_container(project, i, item, offset, current, actor, blocks)
