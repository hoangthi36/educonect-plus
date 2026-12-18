import Resource from '../components/Resource.jsx'
import { Link } from 'react-router-dom'

function PostsPage() {
  return (
    <section className="posts-page">
      <div className="container posts-page__heading">
        <div>
          <span className="eyebrow">Bảng tin công khai</span>
          <h1>Nhu cầu học và giới thiệu gia sư</h1>
        </div>
        <Link className="button button--primary" to="/login">Đăng nhập để đăng bài</Link>
      </div>

      <div className="container">


        <Resource path="/api/posts" empty="Chưa có bài đăng công khai.">{({ items: posts }) => <div className="post-grid">
          {posts.map((post) => (
            <article className="post-card" key={post.id}>
              <div className="post-card__topline">
                <span className={`post-type ${post.type === 'Nhu cầu phụ huynh' ? 'post-type--parent' : ''}`}>
                  {post.type}
                </span>
              </div>
              <h2>{post.title}</h2>
              <p className="post-card__author">{post.author}</p>
              <p>{post.description}</p>
              <dl className="post-details">
                <div><dt>Môn học</dt><dd>{post.subject}</dd></div>
                <div><dt>Khu vực</dt><dd>{post.area}</dd></div>
                <div><dt>Thời gian</dt><dd>{post.schedule}</dd></div>
                <div><dt>Ngân sách</dt><dd>{post.budget}</dd></div>
              </dl>
              <Link className="button button--outline button--small" to="/login">
                Đăng nhập để quan tâm
              </Link>
            </article>
          ))}
        </div>}</Resource>
      </div>
    </section>
  )
}

export default PostsPage
