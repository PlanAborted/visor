"""Which password stores a varlock command needs, read from the env files varlock would load for it.

gate-real-systems.sh imports it: the hook then checks only the app the command needs, and the visor plugin says on the
Go card what the store asks of the user. It reads the files as varlock 1.19.0 finds them
(https://varlock.dev/guides/plugins/, https://varlock.dev/guides/import/) and runs nothing. No value of an env file
leaves it: it answers only the kind of each store and the name of a plugin.

It guides the user, it stops nobody: what it cannot read it answers as UNREAD, which the card says as it is.
"""
import json
import os
import re

ONE_PASSWORD = "1password"
# 1Password with a service account token: it needs no app and asks the user nothing.
ONE_PASSWORD_TOKEN = "1password-token"
# The password manager of Bitwarden, which asks for the master password.
BITWARDEN = "bitwarden"
# Bitwarden with a token or a password varlock is given: it asks the user nothing.
BITWARDEN_TOKEN = "bitwarden-token"
# What varlock keeps encrypted on the Mac: a keychain item, a varlock() value, a saved session or a cached value.
MAC = "mac"
# A command the schema runs to get a value.
COMMAND = "command"
# A plugin this module does not know, by its name.
OTHER = "other"
UNREAD = "unread"

ALWAYS_LOADED = (".env.schema", ".env", ".env.local")
# Files beside the env files that document them: varlock loads none unless an environment has this name.
SAMPLES = {".env.example", ".env.sample", ".env.template"}
# The plugins that read one store in several ways: which one, the line that starts the plugin says.
STARTED = {"1password": {ONE_PASSWORD, ONE_PASSWORD_TOKEN}, "bitwarden": {BITWARDEN, BITWARDEN_TOKEN}}
# The plugins of varlock that hold no secret: one writes types, one signs requests with keys that come from elsewhere.
NOT_STORES = {"effect", "aws-sigv4"}
PLUGIN = re.compile(r"^@([\w.-]+)/([\w.-]+?)(?:-plugin)?(?:@[^@]*)?$")
PATH_START = ("./", "../", "/", "~/")
DECORATOR_LINE = re.compile(r"^\s*#\s*(@.*)$")
COMMENT_LINE = re.compile(r"^\s*#")
DECORATOR = re.compile(r"(?:^|(?<=\s))@(\w+)")
CALL = re.compile(r"(?<![\w.$-])(keychain|varlock|exec|cache)\(")
QUOTES = "\"'`"
# A quote opens a string only where a value or an argument starts, so an apostrophe in a word opens none.
STRING = re.compile(r"(?<![^\s=(,\[])(?:\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)")
SINGLE_QUOTED = re.compile(r"(?<![^\s=(,\[])'(?:\\.|[^'\\])*'")
RUNS_OP = re.compile(r"(^|[\s;&|(/])op\s")
RUNS_BW = re.compile(r"(^|[\s;&|(/])bw\s")


def stores(args, cwd):
    """The stores of varlock <args> run in cwd, each {store, name, sure}; none when its files name no store. sure is
    False for a store that only some environments load."""
    end = args.index("--") if "--" in args else len(args)
    found = Stores(skip_cache="--skip-cache" in args[:end])
    if RUNS_OP.search(" ".join(args[end + 1:]) + " "):
        found.add(ONE_PASSWORD, True)
    try:
        found.load(args[:end], cwd)
    except (OSError, ValueError, RecursionError):
        found.add(UNREAD, True)
    return found.listed()


class Stores:
    def __init__(self, skip_cache):
        self.skip_cache = skip_cache
        self.needs = {}
        self.seen = {}
        self.folders = {}
        self.names_environment = False
        # The plugins of STARTED that are loaded, each with whether every environment loads it.
        self.plugins = {}

    def add(self, store, sure, name=None):
        self.needs[(store, name)] = self.needs.get((store, name), False) or sure

    def listed(self):
        for plugin, sure in self.plugins.items():
            if not STARTED[plugin] & {store for store, _ in self.needs}:
                self.add(plugin, sure)
        return [{"store": store, "name": name, "sure": sure} for (store, name), sure in self.needs.items()]

    def load(self, options, cwd):
        self.names_environment = any(a == "--env" or a.startswith("--env=") for a in options)
        sure = not any(a == "--filter" or a.startswith("--filter=") for a in options)
        for entry in entries(options, cwd):
            if os.path.isdir(entry):
                self.read_folder(entry, sure)
            else:
                self.read_file(entry, sure)
        # Which environment runs is known only at the run, and a file read here can name another folder.
        read = set()
        while self.names_environment and (folder := next((f for f in self.folders if f not in read), None)):
            read.add(folder)
            for name in sorted(os.listdir(folder)):
                path = os.path.join(folder, name)
                if name.startswith(".env.") and name not in SAMPLES and name not in ALWAYS_LOADED and os.path.isfile(path):
                    self.read_file(path, False)

    def read_folder(self, folder, sure):
        files = [path for path in (os.path.join(folder, name) for name in ALWAYS_LOADED) if os.path.isfile(path)]
        if not files:
            raise FileNotFoundError(folder)
        self.folders[folder] = True
        for path in files:
            self.read_file(path, sure)

    def read_file(self, path, sure):
        path = os.path.normpath(path)
        if self.seen.get(path, None) in (True, sure):
            return
        self.seen[path] = sure
        with open(path, encoding="utf-8") as f:
            decorators, values = split(f.read())
        named = list(parse_decorators(decorators))
        disabled = next((value for name, value, _ in named if name == "disable"), "false")
        if disabled in ("", "true"):
            return
        sure = sure and disabled == "false"
        self.read_calls(decorators + "\n" + values, sure)
        for name, _, args in named:
            self.read_decorator(name, args or "", sure, path)

    def read_decorator(self, name, args, sure, path):
        listed, options = arguments(args)
        if name in ("currentEnv", "envFlag"):
            self.names_environment = True
        elif name == "plugin":
            self.read_plugin(listed[0] if listed else "", sure)
        elif name == "import":
            self.read_import(listed, options, sure, path)
        elif name == "initOp":
            self.read_one_password(options, sure)
        elif name == "initBitwarden":
            self.add(BITWARDEN_TOKEN, sure)
        elif name == "initBwp" and {"sessionToken", "masterPassword"} & set(options):
            self.add(BITWARDEN_TOKEN, sure)
        elif name == "initBwp":
            self.add(BITWARDEN, sure)
            self.add_cached(sure)
        if options.get("cacheTtl", "false") not in ("false", ""):
            self.add_cached(sure)

    def read_one_password(self, options, sure):
        """The app answers when allowAppAuth lets it and no token is given; a token can be empty in some environments."""
        app = options.get("allowAppAuth", "false")
        if "token" not in options:
            self.add(ONE_PASSWORD, sure and app in ("true", "false"))
        elif app == "false":
            self.add(ONE_PASSWORD_TOKEN, sure)
        else:
            self.add(ONE_PASSWORD, False)

    def add_cached(self, sure):
        if not self.skip_cache:
            self.add(MAC, sure)

    def read_plugin(self, source, sure):
        if source.startswith(PATH_START):
            self.add(OTHER, sure, "a plugin of this repo")
            return
        match = PLUGIN.match(source)
        if not match:
            self.add(UNREAD, sure)
            return
        scope, plugin = match.groups()
        if scope != "varlock":
            self.add(OTHER, sure, f"the {scope}/{plugin} plugin")
        elif plugin in STARTED:
            self.plugins[plugin] = self.plugins.get(plugin, False) or sure
        elif plugin not in NOT_STORES:
            self.add(OTHER, sure, f"the {plugin} plugin")

    def read_import(self, listed, options, sure, path):
        enabled = options.get("enabled", "true")
        if enabled == "false":
            return
        sure = sure and enabled == "true" and len(listed) == 1 and not {"pick", "omit"} & set(options)
        source = listed[0] if listed else ""
        if not source.startswith(PATH_START) or "$" in source:
            self.add(UNREAD, sure)
            return
        target = os.path.join(os.path.dirname(path), os.path.expanduser(source))
        if options.get("allowMissing") == "true" and not os.path.exists(target):
            return
        # One import that cannot be read hides nothing the other files name.
        try:
            if source.endswith("/"):
                self.read_folder(os.path.normpath(target), sure)
            else:
                self.read_file(target, sure)
        except (OSError, ValueError):
            self.add(UNREAD, sure)

    def read_calls(self, text, sure):
        code = without_comments(STRING.sub(blank, text))
        for call in CALL.finditer(code):
            if call.group(1) == "exec":
                self.read_command(text[call.end():closing(text, call.end() - 1)], sure)
            elif call.group(1) == "cache":
                self.add_cached(sure)
            else:
                self.add(MAC, sure)
        for shell in re.finditer(r"\$\(", without_comments(SINGLE_QUOTED.sub(blank, text), code)):
            self.read_command(text[shell.end():closing(text, shell.end() - 1)], sure)

    def read_command(self, command, sure):
        command = command.strip().strip(QUOTES) + " "
        self.add(ONE_PASSWORD if RUNS_OP.search(command) else BITWARDEN if RUNS_BW.search(command) else COMMAND, sure)


def entries(options, cwd):
    """The files and folders varlock starts from: each --path, else loadPath of package.json, else cwd itself."""
    if not os.path.isabs(cwd):
        raise ValueError("the folder is not known")
    paths = [options[i + 1] for i, a in enumerate(options[:-1]) if a in ("--path", "-p")]
    paths += [a.split("=", 1)[1] for a in options if a.startswith(("--path=", "-p="))]
    paths = paths or load_paths(cwd) or [cwd]
    return [os.path.join(cwd, os.path.expanduser(path)) for path in paths]


def load_paths(cwd):
    try:
        with open(os.path.join(cwd, "package.json"), encoding="utf-8") as f:
            package = json.load(f)
    except (OSError, ValueError):
        return []  # varlock goes on without a package.json it cannot read
    varlock = package.get("varlock") if isinstance(package, dict) else None
    path = varlock.get("loadPath") if isinstance(varlock, dict) else None
    paths = path if isinstance(path, list) else [path] if path else []
    if not all(isinstance(each, str) for each in paths):
        raise ValueError("loadPath")
    return paths


def split(text):
    """The decorators of an env file and its values, each as text, with no other comment."""
    decorators, values, open_call = [], [], False
    for line in text.splitlines():
        if COMMENT_LINE.match(line):
            start = DECORATOR_LINE.match(line)
            if open_call:
                decorators[-1] += "\n" + line.split("#", 1)[1]
            elif start:
                decorators.append(start.group(1))
            else:
                continue
            code = STRING.sub(blank, decorators[-1])
            open_call = code.count("(") > code.count(")")
        else:
            open_call = False
            values.append(line)
    return "\n".join(decorators), "\n".join(values)


def parse_decorators(text):
    """Each decorator as (name, value, args): @name, @name=value or @name(args)."""
    at = 0
    while match := DECORATOR.search(text, at):
        at = match.end()
        value, args = "", None
        if text[at:at + 1] == "(":
            end = closing(text, at)
            args, at = text[at + 1:end], end
            value = args
        elif text[at:at + 1] == "=":
            code = STRING.sub(blank, text)
            end = at + 1
            while end < len(code) and not code[end].isspace():
                end = closing(text, end) + 1 if code[end] == "(" else end + 1
            value, at = text[at + 1:end], end
        yield match.group(1), value.strip(), args


def arguments(text):
    """The arguments of a call: those by place, and those by name."""
    listed, options, start, depth = [], {}, 0, 0
    code = STRING.sub(blank, text)
    for i, char in enumerate(code + ","):
        depth += (char in "([") - (char in ")]")
        if char != "," or depth > 0:
            continue
        each = text[start:i].strip()
        start = i + 1
        name = re.match(r"(\w+)\s*=\s*", each)
        if name:
            options[name.group(1)] = each[name.end():].strip(QUOTES)
        elif each:
            listed.append(each.strip(QUOTES))
    return listed, options


def closing(text, start):
    """Where the parenthesis at start closes, or the end of the text."""
    depth = 0
    # From start on, so a string the parenthesis itself stands in ("$(...)") blanks nothing.
    for i, char in enumerate(STRING.sub(blank, text[start:])):
        depth += (char == "(") - (char == ")")
        if depth == 0:
            return start + i
    return len(text)


def blank(match):
    """A string with its words blanked, so each place in the text stays where it was."""
    return re.sub(r"[^\n]", " ", match.group(0))


def without_comments(text, code=None):
    """text with the comment at the end of each line blanked; code is the same text with its strings blanked."""
    out = list(text)
    for comment in re.finditer(r"(?<=\s)#[^\n]*", code or text):
        out[comment.start():comment.end()] = " " * len(comment.group(0))
    return "".join(out)
