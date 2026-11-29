const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const hash = file => {
  const bytes = fs.readFileSync(file);
  // Windows checkout可转换文本换行；图片仍逐字节比较，不放宽像素或alpha检查。
  const content = /\.(json|html)$/.test(file) ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes;
  return crypto.createHash('sha256').update(content).digest('hex');
};
function resolveFile(root, relative) {
  const result = path.resolve(root, relative);
  if (!result.startsWith(path.resolve(root) + path.sep)) throw Error('路径超出工作区：' + relative);
  return result;
}
function preflight(root, inputs, outputs, { replace = false, verify = false } = {}) {
  for (const item of inputs) {
    const file = resolveFile(root, item.path);
    if (!fs.existsSync(file) || hash(file) !== item.sha256) throw Error('源文件缺失或哈希不符：' + item.path);
  }
  for (const item of outputs) {
    const file = resolveFile(root, item.path);
    if (!fs.existsSync(file)) continue;
    if (hash(file) !== item.sha256) throw Error('目标已被其他批次修改，拒绝覆盖：' + item.path);
    if (!replace && !verify) throw Error('目标已存在：' + item.path + '；只核验请用 --verify-only');
  }
}
function publish(root, stageRoot, outputs, { verify = false } = {}) {
  // 全批完成后再次检查归属，避免长时间生成期间覆盖别人改动。
  preflight(root, [], outputs, { replace: true, verify });
  for (const item of outputs) {
    if (hash(resolveFile(stageRoot, item.path)) !== item.sha256) throw Error('隔离复跑结果与已审批次不同：' + item.path);
  }
  if (verify) return;
  // 批量替换若发生I/O错误，恢复全部已写文件；不声称跨文件断电原子性。
  const backup = outputs.map(item => {
    const file = resolveFile(root, item.path);
    return { file, data: fs.existsSync(file) ? fs.readFileSync(file) : null };
  });
  const written = [];
  try {
    for (let i = 0; i < outputs.length; i++) {
      fs.mkdirSync(path.dirname(backup[i].file), { recursive: true });
      written.push(backup[i]);
      fs.copyFileSync(resolveFile(stageRoot, outputs[i].path), backup[i].file);
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const item of written.reverse()) {
      try {
        if (item.data) fs.writeFileSync(item.file, item.data);
        else if (fs.existsSync(item.file)) fs.unlinkSync(item.file);
      } catch (rollbackError) {
        rollbackErrors.push({ file: item.file, error: rollbackError });
      }
    }
    if (rollbackErrors.length) throw new AggregateError(
      [error, ...rollbackErrors.map(item => item.error)],
      '写入失败：' + error.message + '；回滚失败：' + rollbackErrors.map(item => item.file + '（' + item.error.message + '）').join('、'),
      { cause: error }
    );
    throw error;
  }
}
module.exports = { hash, preflight, publish, resolveFile };
