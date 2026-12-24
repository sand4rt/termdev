do
  local namespace = vim.api.nvim_create_namespace('webdevtools')
  local project, editor_window

  -- Lets webdevtools started outside Neovim prefer the instance used last.
  local function focus() vim.g.webdevtools_focus = os.time() end
  focus()
  vim.api.nvim_create_autocmd('FocusGained', { callback = focus })

  local function attach(port, url)
    require('dap').run({
      name = 'Attach browser', type = 'pwa-chrome', request = 'attach',
      address = '127.0.0.1', port = port, urlFilter = url,
      webRoot = project or vim.fn.getcwd(), sourceMaps = true,
      skipFiles = { '**/node_modules/**' },
    })
  end

  vim.api.nvim_create_user_command('DebugAttach', function(opts)
    attach(9222, opts.args ~= '' and opts.args or nil)
  end, { nargs = '?' })

  vim.api.nvim_create_user_command('WebDevTools', function(opts)
    project = vim.fs.root(0, 'package.json') or vim.fn.getcwd()
    editor_window = vim.api.nvim_get_current_win()
    local cmd = { 'webdevtools' }
    if opts.args ~= '' then vim.list_extend(cmd, { '--target', opts.args, '--no-sidebar' }) end
    vim.cmd('botright split | enew')
    vim.fn.jobstart(cmd, { term = true, cwd = project, env = {
      WEBDEVTOOLS_NVIM = vim.v.servername, WEBDEVTOOLS_ROOT = project,
    } })
    vim.cmd.startinsert()
  end, { nargs = '?' })

  -- Sends code to the most recently started webdevtools and echoes the result.
  local function run(code)
    local dir = os.getenv('XDG_RUNTIME_DIR') or vim.fn.fnamemodify(vim.fn.tempname(), ':h:h')
    local sockets = vim.fn.glob(dir .. '/webdevtools.*.sock', false, true)
    table.sort(sockets, function(a, b) return vim.fn.getftime(a) > vim.fn.getftime(b) end)
    if not sockets[1] then return vim.notify('No webdevtools running', vim.log.levels.WARN) end
    local pipe, reply = vim.uv.new_pipe(false), ''
    pipe:connect(sockets[1], function(err)
      if err then
        pipe:close()
        return vim.schedule(function() vim.notify('webdevtools: ' .. err, vim.log.levels.ERROR) end)
      end
      pipe:write(vim.json.encode({ code = code }) .. '\n')
      pipe:read_start(function(_, chunk)
        if chunk then reply = reply .. chunk return end
        pipe:close()
        vim.schedule(function()
          local ok, msg = pcall(vim.json.decode, reply)
          vim.api.nvim_echo({ { ok and tostring(msg.result) or reply } }, true, {})
        end)
      end)
    end)
  end

  vim.api.nvim_create_user_command('WebDevToolsRun', function(opts)
    run(table.concat(vim.api.nvim_buf_get_lines(0, opts.line1 - 1, opts.line2, false), '\n'))
  end, { range = '%' })

  local function edit(path)
    vim.cmd('new')
    local buf = vim.api.nvim_get_current_buf()
    local dir = vim.fs.dirname(path)
    vim.api.nvim_buf_set_name(buf, 'webdevtools://' .. path)
    vim.bo[buf].buftype = 'acwrite'
    vim.bo[buf].bufhidden = 'wipe'
    vim.bo[buf].swapfile = false
    vim.api.nvim_buf_set_lines(buf, 0, -1, false, vim.fn.readfile(path, 'b'))
    vim.bo[buf].filetype = vim.filetype.match({ filename = path }) or 'text'
    vim.bo[buf].modified = false
    local saved = false
    vim.api.nvim_create_autocmd('BufWriteCmd', { buffer = buf, callback = function()
      if saved then error('Draft already applied; open a new draft') end
      vim.fn.writefile(vim.api.nvim_buf_get_lines(buf, 0, -1, false), path, 'b')
      vim.fn.writefile({}, dir .. '/save')
      saved = true
      vim.bo[buf].modified = false
      vim.schedule(function()
        if vim.api.nvim_buf_is_valid(buf) then vim.api.nvim_buf_delete(buf, {}) end
      end)
    end })
    vim.api.nvim_create_autocmd('BufWipeout', { buffer = buf, callback = function()
      if not saved and vim.fn.isdirectory(dir) == 1 then vim.fn.writefile({}, dir .. '/cancel') end
    end })
  end

  -- Called by webdevtools through `nvim --remote-expr`.
  function WebDevToolsReceive(encoded)
    local msg = vim.json.decode(vim.base64.decode(encoded))
    local data = msg.data
    if msg.action == 'debug' then
      attach(data.port, data.url)
    elseif msg.action == 'edit' then
      edit(data.path)
    elseif msg.action == 'source' or msg.action == 'breakpoint' then
      if editor_window and vim.api.nvim_win_is_valid(editor_window) then
        vim.api.nvim_set_current_win(editor_window)
      end
      vim.cmd.edit({ args = { vim.fn.fnameescape(data.filename) } })
      vim.api.nvim_win_set_cursor(0, { data.lnum, data.col - 1 })
      if msg.action == 'breakpoint' then require('dap').toggle_breakpoint() end
    elseif msg.action == 'quickfix' then
      vim.fn.setqflist({}, ' ', { title = 'Browser errors', items = data })
      vim.diagnostic.reset(namespace)
      local groups = {}
      for _, item in ipairs(data) do
        local buf = vim.fn.bufadd(item.filename)
        groups[buf] = groups[buf] or {}
        table.insert(groups[buf], { lnum = item.lnum - 1, col = item.col - 1,
          message = item.text, severity = vim.diagnostic.severity.ERROR, source = 'browser' })
      end
      for buf, diagnostics in pairs(groups) do vim.diagnostic.set(namespace, buf, diagnostics) end
      vim.cmd('cwindow')
    else
      return 'Unknown editor action'
    end
    return 'ok'
  end
end
