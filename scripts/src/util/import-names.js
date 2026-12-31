const FROM_MODULE = /from\s*(['"])([^'"]+)\1/;

/** Maps the names an import brings into a file to the library path they come from. */
export function importedNames(language, source) {
  const text = source.replace(/\s+/g, ' ').replace(/;$/, '').trim();

  switch (language) {
    case 'kotlin':
    case 'java':
      return jvmImport(text);
    case 'python':
      return pythonImport(text);
    case 'go':
      return goImport(text);
    default:
      return moduleImport(text);
  }
}

function jvmImport(text) {
  const [path, alias] = text.replace(/^import (?:static )?/, '').split(' as ');

  return path.endsWith('*') ? [] : [[alias ?? lastSegment(path, '.'), path]];
}

function pythonImport(text) {
  const from = /^from (\S+) import \(?(.+?)\)?$/.exec(text);
  const names = from ? from[2] : text.replace(/^import /, '');

  return names.split(',')
    .map((name) => name.trim().split(' as '))
    .filter(([name]) => name && name !== '*')
    .map(([name, alias]) => [alias ?? name.split('.')[0], from ? `${from[1]}.${name}` : name]);
}

function goImport(text) {
  const match = /^(?:(\S+) )?"([^"]+)"$/.exec(text);

  return match ? [[match[1] ?? lastSegment(match[2], '/'), match[2]]] : [];
}

function moduleImport(text) {
  const module = FROM_MODULE.exec(text)?.[2];

  if (!module)
    return [];

  const clause = text.slice('import '.length, text.lastIndexOf(' from'));

  return clause.replace(/[{}]/g, '')
    .split(',')
    .map((name) => name.trim().replace(/^type /, '').split(' as '))
    .filter(([name]) => name)
    .map(([name, alias]) => [alias ?? name, `${module}#${name}`]);
}

function lastSegment(path, separator) {
  return path.slice(path.lastIndexOf(separator) + 1);
}
