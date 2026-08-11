import { useState, useEffect, useRef } from 'react'
import './App.css'

interface Todo {
  id: number
  text: string
  completed: boolean
  createdAt: number
}

type FilterType = 'all' | 'active' | 'completed'

function App() {
  const [todos, setTodos] = useState<Todo[]>(() => {
    const saved = localStorage.getItem('todos')
    return saved ? JSON.parse(saved) : []
  })
  const [inputValue, setInputValue] = useState('')
  const [filter, setFilter] = useState<FilterType>('all')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingText, setEditingText] = useState('')
  const [animatingIds, setAnimatingIds] = useState<Set<number>>(new Set())
  const inputRef = useRef<HTMLInputElement>(null)
  const editInputRef = useRef<HTMLInputElement>(null)

  // 持久化到 localStorage
  useEffect(() => {
    localStorage.setItem('todos', JSON.stringify(todos))
  }, [todos])

  // 编辑时自动聚焦
  useEffect(() => {
    if (editingId !== null && editInputRef.current) {
      editInputRef.current.focus()
    }
  }, [editingId])

  // 添加 Todo
  const addTodo = () => {
    const text = inputValue.trim()
    if (!text) return

    const newTodo: Todo = {
      id: Date.now(),
      text,
      completed: false,
      createdAt: Date.now()
    }

    setAnimatingIds(prev => new Set([...prev, newTodo.id]))
    setTodos(prev => [newTodo, ...prev])
    setInputValue('')
    inputRef.current?.focus()

    setTimeout(() => {
      setAnimatingIds(prev => {
        const next = new Set(prev)
        next.delete(newTodo.id)
        return next
      })
    }, 500)
  }

  // 删除 Todo
  const deleteTodo = (id: number) => {
    setAnimatingIds(prev => new Set([...prev, id]))
    setTimeout(() => {
      setTodos(prev => prev.filter(todo => todo.id !== id))
      setAnimatingIds(prev => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 300)
  }

  // 切换完成状态
  const toggleTodo = (id: number) => {
    setTodos(prev =>
      prev.map(todo =>
        todo.id === id ? { ...todo, completed: !todo.completed } : todo
      )
    )
  }

  // 开始编辑
  const startEditing = (todo: Todo) => {
    setEditingId(todo.id)
    setEditingText(todo.text)
  }

  // 保存编辑
  const saveEditing = () => {
    if (editingId === null) return
    const text = editingText.trim()
    if (!text) {
      deleteTodo(editingId)
    } else {
      setTodos(prev =>
        prev.map(todo =>
          todo.id === editingId ? { ...todo, text } : todo
        )
      )
    }
    setEditingId(null)
    setEditingText('')
  }

  // 清除已完成
  const clearCompleted = () => {
    const completedIds = todos.filter(t => t.completed).map(t => t.id)
    setAnimatingIds(prev => new Set([...prev, ...completedIds]))
    setTimeout(() => {
      setTodos(prev => prev.filter(todo => !todo.completed))
      setAnimatingIds(new Set())
    }, 300)
  }

  // 筛选
  const filteredTodos = todos.filter(todo => {
    if (filter === 'active') return !todo.completed
    if (filter === 'completed') return todo.completed
    return true
  })

  // 统计
  const totalCount = todos.length
  const activeCount = todos.filter(t => !t.completed).length
  const completedCount = todos.filter(t => t.completed).length

  // 键盘事件
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      addTodo()
    }
  }

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      saveEditing()
    } else if (e.key === 'Escape') {
      setEditingId(null)
      setEditingText('')
    }
  }

  return (
    <div className="app">
      <div className="container">
        {/* 头部 */}
        <header className="header">
          <h1 className="title">
            <span className="title-icon">✨</span>
            Todo List
          </h1>
          <p className="subtitle">高效管理你的每一天</p>
        </header>

        {/* 输入区域 */}
        <div className="input-section">
          <input
            ref={inputRef}
            type="text"
            className="todo-input"
            placeholder="添加新任务..."
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button className="add-btn" onClick={addTodo} disabled={!inputValue.trim()}>
            <span className="btn-icon">+</span>
            添加
          </button>
        </div>

        {/* 筛选和统计 */}
        <div className="toolbar">
          <div className="filters">
            <button
              className={`filter-btn ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              全部 <span className="badge">{totalCount}</span>
            </button>
            <button
              className={`filter-btn ${filter === 'active' ? 'active' : ''}`}
              onClick={() => setFilter('active')}
            >
              进行中 <span className="badge">{activeCount}</span>
            </button>
            <button
              className={`filter-btn ${filter === 'completed' ? 'active' : ''}`}
              onClick={() => setFilter('completed')}
            >
              已完成 <span className="badge">{completedCount}</span>
            </button>
          </div>
          {completedCount > 0 && (
            <button className="clear-btn" onClick={clearCompleted}>
              清除已完成
            </button>
          )}
        </div>

        {/* 进度条 */}
        {totalCount > 0 && (
          <div className="progress-section">
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${(completedCount / totalCount) * 100}%` }}
              />
            </div>
            <span className="progress-text">
              {completedCount}/{totalCount} 已完成 ({totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0}%)
            </span>
          </div>
        )}

        {/* Todo 列表 */}
        <ul className="todo-list">
          {filteredTodos.length === 0 && (
            <li className="empty-state">
              <span className="empty-icon">
                {filter === 'all' ? '📝' : filter === 'active' ? '🎉' : '📋'}
              </span>
              <p>
                {filter === 'all'
                  ? '还没有任务，添加一个吧！'
                  : filter === 'active'
                  ? '所有任务都已完成！'
                  : '还没有已完成的任务'}
              </p>
            </li>
          )}
          {filteredTodos.map(todo => (
            <li
              key={todo.id}
              className={`todo-item ${todo.completed ? 'completed' : ''} ${
                animatingIds.has(todo.id) ? 'animating' : ''
              }`}
            >
              <button
                className={`checkbox ${todo.completed ? 'checked' : ''}`}
                onClick={() => toggleTodo(todo.id)}
              >
                {todo.completed && '✓'}
              </button>

              {editingId === todo.id ? (
                <input
                  ref={editInputRef}
                  type="text"
                  className="edit-input"
                  value={editingText}
                  onChange={e => setEditingText(e.target.value)}
                  onBlur={saveEditing}
                  onKeyDown={handleEditKeyDown}
                />
              ) : (
                <span
                  className="todo-text"
                  onDoubleClick={() => startEditing(todo)}
                >
                  {todo.text}
                </span>
              )}

              <div className="todo-actions">
                <button
                  className="action-btn edit-btn"
                  onClick={() => startEditing(todo)}
                  title="编辑"
                >
                  ✏️
                </button>
                <button
                  className="action-btn delete-btn"
                  onClick={() => deleteTodo(todo.id)}
                  title="删除"
                >
                  🗑️
                </button>
              </div>
            </li>
          ))}
        </ul>

        {/* 底部提示 */}
        <footer className="footer">
          <p>💡 双击任务文字可快速编辑</p>
        </footer>
      </div>
    </div>
  )
}

export default App
