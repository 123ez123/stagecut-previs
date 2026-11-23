"""让浏览器关页后能按作品找回排演。模型产物与浏览器核验完成的工程分别保存。"""
import re
from project_store import Conflict, read, write
from outline_store import plan_hash


class RehearsalStore:
    def __init__(self, root, projects):
        self.root = root
        self.projects = projects

    @staticmethod
    def basis(data):
        # 切换工作区和播放头只改变视图。剧本、设定、镜头、声音等任一编辑都应保护。
        return plan_hash({k: v for k, v in data.items() if k != 'workspaceView'})

    def parent(self, project, episode):
        return self.projects.episode(project, episode)

    def source(self, request):
        project, episode = request['project'], request['episode']
        data = read(self.parent(project, episode))['data'] or {}
        plan = data.get('planDraft') or {}
        if ((data.get('scriptDraft', data.get('script')) or '').strip() != request['script'].strip()
                or plan.get('outline') != request['outline']):
            raise Conflict('作品中的剧本或导演单已变化，请先保存再排演。')
        return dict(project=project, episode=episode, basis=self.basis(data), rulesVersion=request['rulesVersion'])

    def current_id(self, project, episode):
        self.parent(project, episode)
        try:
            return read(self.root/'作品'/project/(episode + '.json'))['job']
        except FileNotFoundError:
            return None

    def remember(self, job, record):
        write(self.root/(job + '.json'), record)

    def register(self, job, record):
        self.remember(job, record)
        s = record['rehearsal']
        write(self.root/'作品'/s['project']/(s['episode'] + '.json'), {'job': job})

    def fetch(self, job):
        if not isinstance(job, str) or not re.fullmatch('[0-9a-f]{12}', job):
            return None
        try:
            return read(self.root/(job + '.json'))
        except FileNotFoundError:
            return None

    def matches(self, source, data):
        return (source['basis'] == self.basis(data) and
                self.projects.meta(source['project'])['rulesVersion'] == source['rulesVersion'])

    def current(self, project, episode, load):
        job = self.current_id(project, episode)
        record = load(job)
        if not record or 'rehearsal' not in record:
            return {'job': None}
        data = read(self.parent(project, episode))['data'] or {}
        if data.get('rehearsalJob') == job or not self.matches(record['rehearsal'], data):
            return {'job': None}
        found = {'job': job, 'state': record['state'], 'message': record.get('message', '')}
        if record['state'] == 'error' and record.get('progress'):
            found['progress'] = record['progress']
            if record.get('timing'):
                found['timing'] = record['timing']
        return found

    def commit(self, request, load, validate):
        job = request['job']
        record = load(job)
        project, episode = request['project'], request['episode']
        if self.current_id(project, episode) != job or record.get('state') != 'done':
            raise Conflict('排演记录已变化，请重新打开作品查看。')
        current = read(self.parent(project, episode))
        data = current['data'] or {}
        if data.get('rehearsalJob') == job:
            # 两个窗口完成同一批时，以先保存的版本为准，也保留随后发生的人工编辑。
            return {'revision': current['revision'], 'data': data}
        if not self.matches(record['rehearsal'], data):
            raise Conflict('排演期间作品发生了编辑。已保留当前作品与排演记录，请重新打开核对。')
        output = dict(request['data'], rehearsalJob=job)
        result = self.projects.act(dict(op='save', project=project, episode=episode,
                                        data=output, revision=current['revision']), validate)
        return result
