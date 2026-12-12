import { filtered } from '../utils/gym.js'

function DataTable({ headers, children }) {
  return <div className="table-wrap"><table className="data-table"><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{children.length ? children : <tr><td className="empty-cell" colSpan={headers.length}>Chưa có dữ liệu</td></tr>}</tbody></table></div>
}

function RoomsPage({ data, searchTerm, canManage, onAction }) {
  const records = filtered(data.rooms, (item) => [item.name, item.capacity], searchTerm)

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="mini-label">Master data</p>
          <h3>Phòng tập</h3>
          <p className="page-description">Quản lý tên phòng và sức chứa để phân công lớp tập.</p>
        </div>
        {canManage && <button className="primary-btn" type="button" onClick={() => onAction({ action: 'create' })}>+ Thêm phòng</button>}
      </div>
      <section className="panel">
        <DataTable headers={['Tên phòng', 'Sức chứa', 'Thao tác']}>
          {records.map((item) => (
            <tr key={item.id}>
              <td><strong>{item.name}</strong></td>
              <td>{item.capacity}</td>
              <td className="actions-cell">
                {canManage && <button className="table-action" type="button" onClick={() => onAction({ action: 'edit', id: item.id })}>Sửa</button>}
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
    </>
  )
}

export default RoomsPage
