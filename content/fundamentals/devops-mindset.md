---
title: DevOps Mindset
group: Start
summary: 10 câu hỏi về cách nghĩ DevOps trong phỏng vấn, kèm khung trả lời 5 bước, câu trả lời mẫu tiếng Anh dễ nói và câu hỏi đào sâu.
---

## 1. Mindset là gì, và người ta kiểm tra thế nào?

Câu hỏi về tool kiểm tra bạn **biết gì**. Câu hỏi về mindset kiểm tra bạn **nghĩ thế nào** khi không có đáp án sẵn.

Cùng một câu hỏi, hai cách trả lời: *"How would you improve our deployment?"*

| Trả lời yếu | Trả lời có mindset |
| --- | --- |
| "I would use Argo CD and Kubernetes." | "First, I would ask what hurts today. Is it slow, or does it fail often?" |
| Bắt đầu bằng tên tool | Bắt đầu bằng vấn đề |
| Không nói đánh đổi | Nói được cái giá phải trả |
| "It will be better." | "Now it takes 45 minutes. I want 10. I will measure it after the change." |

Người phỏng vấn thường mở đầu bằng câu đơn giản, rồi hỏi "why?" nhiều lần. Học thuộc thì chỉ qua được câu đầu. Hiểu lý do thì đi tiếp được.

## 2. Khung 5 bước dùng cho mọi câu

```
Vấn đề -> Cách làm và lý do -> Đo -> Người khác dùng được không? -> Còn thiếu gì?
```

| Bước | Tự hỏi | Câu mở đầu tiếng Anh |
| --- | --- | --- |
| 1. Vấn đề | Ai đang bị chậm, bị rủi ro, hay phải làm tay? | "The problem was that..." |
| 2. Cách làm và lý do | Vì sao chọn cách này? Bỏ cách nào? Đánh đổi gì? | "I chose... because... The trade-off is..." |
| 3. Đo | Trước và sau khác nhau bao nhiêu? | "Before, it took... Now it takes..." |
| 4. Người khác | Người khác tự làm được không, hay phải chờ mình? | "Now other people can run it themselves." |
| 5. Còn thiếu | Bước tiếp theo là gì? | "It is not perfect yet. The next step is..." |

### Ví dụ: áp khung vào một việc nhỏ

Tình huống chung: trước mỗi lần release, một kỹ sư kiểm tra tay 20 server, mất 40 phút.

1. **Vấn đề:** chậm, dễ sót, và cả team phải chờ một người.
2. **Cách làm:** viết một job chạy các bước kiểm tra. Chọn job trong CI có sẵn thay vì dựng tool mới, vì ít thứ phải bảo trì hơn. Đánh đổi: script cũng cần được cập nhật khi hệ thống đổi.
3. **Đo:** từ 40 phút còn 5 phút.
4. **Người khác:** developer tự bấm chạy, không cần nhắn ai.
5. **Còn thiếu:** job vẫn bấm tay. Bước sau là cho nó chạy tự động trước mỗi release.

> **Trả lời bằng tiếng Anh:** The problem was that one engineer checked 20 servers by hand before each release. It took 40 minutes and people had to wait. I put the checks in a CI job, because we already had CI and I did not want to run a new tool. The trade-off is that we must keep the script up to date. Now it takes 5 minutes and developers can run it themselves. The next step is to run it automatically before every release.

Đây là ví dụ để luyện khung. Khi phỏng vấn, thay bằng **chuyện thật và số thật của bạn**.

## 3. 10 câu hỏi

Cách luyện: đọc câu hỏi, tự nói 60 giây, rồi mới xem câu mẫu. Chỗ `[...]` là chỗ điền ví dụ thật của bạn. Câu 1, 3 và 10 có thêm một **ví dụ điền mẫu**. Đó là tình huống giả định để bạn thấy độ dài và cách kể, đừng kể nó như chuyện của mình.

### 1. What does DevOps mean to you?

**Kiểm tra gì:** bạn coi DevOps là tool, là chức danh, hay là cách làm việc chung.

**Ý chính:** dev và ops cùng chịu trách nhiệm đưa thay đổi lên production **nhanh và an toàn**. Tool chỉ giúp việc đó dễ hơn.

> **Trả lời bằng tiếng Anh:** For me, DevOps is a way of working, not a tool or a job title. Developers and operations share one goal: to deliver changes fast and safely. Tools like CI/CD help, but the important part is shared responsibility and quick feedback. For example, [a time you helped another team do something without waiting for you].

**Ví dụ điền mẫu (giả định):**

> For example, developers had to send us a ticket to restart a test server, and they waited about two hours. I made a small job with a list of allowed servers. Now they restart it themselves in three minutes, and the job keeps a log.

Đủ 3 ý: trước đây chờ gì, bạn làm gì, bây giờ khác bao nhiêu.

**Đào sâu:** *"Can a team have CI/CD but no DevOps?"* Có. Nếu dev ném code qua cho ops rồi thôi, pipeline chỉ làm việc đó nhanh hơn.

### 2. How is SRE different from DevOps?

**Kiểm tra gì:** bạn có hiểu vai trò mình đang ứng tuyển không.

**Ý chính:** DevOps là nguyên tắc. SRE là một cách làm cụ thể, có số đo: SLO, error budget, giới hạn toil (việc tay lặp lại), postmortem.

> **Trả lời bằng tiếng Anh:** DevOps gives the principles, and SRE is one practical way to do them. SRE uses clear numbers. For example, a service has an SLO of 99.9%. If we use all of the error budget, we slow down new releases and fix reliability first. So the decision comes from data, not from opinions.

**Đào sâu:** *"Why not 100%?"* Mỗi số 9 thêm vào tốn nhiều tiền và làm chậm việc ra tính năng, còn người dùng thường không nhận ra khác biệt. Xem [SRE in Practice](sre-practice.html).

### 3. What makes a good release?

**Kiểm tra gì:** bạn nghĩ tới rủi ro, hay chỉ nghĩ tới việc deploy xong.

**Ý chính:** nhỏ, lặp lại được, kiểm tra được, quay lại được. Không cần "anh hùng" thức đêm.

> **Trả lời bằng tiếng Anh:** A good release is small, repeatable and easy to roll back. We know before the release what "healthy" means, and we check it after. It should be boring. If a release needs one special person, that is a risk. In my experience, [your release process and one real number].

**Ví dụ điền mẫu (giả định):**

> In my experience, one big release every month was stressful. We had about 30 changes in one night, so it was hard to find the bad one. We moved to one small release every week, with about 7 changes. We check the error rate for 15 minutes after each release. If it is above 1%, we roll back.

Nếu team bạn vẫn release lớn, cứ nói thật, rồi nói bạn muốn chia nhỏ phần nào trước.

**Đào sâu:** *"Why small?"* Thay đổi ít thì khi lỗi tìm nguyên nhân nhanh, và rollback ảnh hưởng ít hơn.

### 4. How do you decide what to automate?

**Kiểm tra gì:** bạn tự động hóa vì có lý do, hay vì thích.

**Ý chính:** nhìn 3 thứ: làm thường xuyên không, làm tay có dễ sai không, có làm người khác phải chờ không.

**Tính nhanh:** một việc 20 phút, 3 lần mỗi tuần là 1 giờ mỗi tuần, khoảng 52 giờ mỗi năm. Viết script mất 16 giờ thì khoảng 16 tuần là hòa vốn. Việc 20 phút, 1 lần mỗi năm thì chỉ cần viết runbook (tài liệu từng bước).

> **Trả lời bằng tiếng Anh:** I look at three things: how often we do it, how easy it is to make a mistake, and who has to wait. If a task takes 20 minutes, three times a week, that is about 52 hours a year, so it is worth it. If we do it once a year, a clear runbook is enough. I also start small: write the steps down, automate one part, then the rest.

**Đào sâu:** *"When would you not automate?"* Khi quy trình còn đang thay đổi, khi việc rất hiếm, hoặc khi quyết định cần con người, ví dụ lúc chốt cutover. Tự động hóa một quy trình sai chỉ làm lỗi xảy ra nhanh hơn.

### 5. The change process here is heavy. What do you do?

**Kiểm tra gì:** bạn có tôn trọng quy định không, và có cải tiến được trong khuôn khổ đó không.

**Ý chính:** **không đi đường vòng.** Hiểu quy trình bảo vệ điều gì, rồi làm cho việc tuân thủ tốn ít công hơn.

> **Trả lời bằng tiếng Anh:** I would not skip the process. First, I want to understand what risk it protects us from. Then I would make it cheaper to follow. For example, we can create the change document from a template, collect test results automatically, and review it before we submit. The control stays, but the manual work goes down.

**Đào sâu:** *"What if it is still too slow?"* Mang số liệu tới người sở hữu quy trình: bao nhiêu thay đổi rủi ro thấp, bao lâu chờ duyệt. Đề xuất luồng "standard change" được duyệt trước cho loại thay đổi nhỏ, làm nhiều lần và chưa từng gây sự cố.

### 6. A release breaks production. Who is responsible?

**Kiểm tra gì:** bạn đổ lỗi, hay tìm lỗ hổng của hệ thống.

**Ý chính:** cả team. Khôi phục dịch vụ trước, tìm nguyên nhân sau. Câu hỏi đúng là "vì sao hệ thống để lỗi này lọt qua?".

> **Trả lời bằng tiếng Anh:** The whole team. First, we restore the service, usually with a rollback. After that, we ask why our process let this problem go to production, not who made the mistake. Maybe a test was missing, or the check after the release was too simple. Then we agree on actions, with an owner and a date for each one.

**Đào sâu:** *"But one person did make a mistake."* Đúng, và người khác sẽ lặp lại nếu hệ thống không đổi. Nếu phạt, lần sau mọi người giấu lỗi. Blameless không có nghĩa là không ai làm gì: mỗi việc cần sửa vẫn có người phụ trách.

### 7. What do you think about "You build it, you run it"?

**Kiểm tra gì:** bạn có thấy cả mặt lợi và mặt hại không.

**Ý chính:** người viết code cũng vận hành nó thì phản hồi nhanh hơn. Nhưng cần tool, đào tạo và lịch trực hợp lý, nếu không sẽ kiệt sức.

> **Trả lời bằng tiếng Anh:** I like the idea, because the team feels the problems of its own service and fixes them faster. But it needs support: good monitoring, clear runbooks and a fair on-call schedule. If another team runs production, we can still keep the feedback short. For example, we can review incidents together and share the same dashboards.

**Đào sâu:** *"Should every team do it?"* Không bắt buộc. Team quá nhỏ khó trực 24/7. Khi đó có thể chia sẻ on-call, hoặc để SRE cùng vận hành các dịch vụ quan trọng.

### 8. Why is self-service important?

**Kiểm tra gì:** bạn có tự biến mình thành nút cổ chai không.

**Ý chính:** nếu chỉ một người làm được, mọi người phải chờ người đó. Self-service cần có **guardrail** (giới hạn an toàn).

> **Trả lời bằng tiếng Anh:** If only one person can do a task, that person becomes a bottleneck. With self-service, other teams can do it at any time. But it must be safe, so I add guardrails: limited options, input checks, permissions and logs. For example, a developer can create a test environment with a form, but only in approved sizes, and it is deleted after seven days.

**Đào sâu:** *"What can go wrong?"* Chi phí tăng vì ai cũng tạo tài nguyên, hoặc quyền quá rộng. Vì vậy cần hạn mức, thời hạn tự xóa và log ghi ai làm gì.

### 9. How do you measure if DevOps is working?

**Kiểm tra gì:** bạn có dùng số không, và có hiểu số có thể gây hiểu nhầm không.

**Ý chính:** 4 chỉ số DORA quen thuộc. Hai chỉ số về tốc độ, hai về độ ổn định. Phải nhìn cùng nhau.

| Chỉ số | Hỏi gì | Ví dụ |
| --- | --- | --- |
| Deployment frequency | Deploy bao lâu một lần? | 20 lần mỗi tháng |
| Lead time for changes | Từ commit tới production mất bao lâu? | 2 ngày |
| Change failure rate | Bao nhiêu phần trăm lần deploy gây lỗi? | 2 / 20 = 10% |
| Failed deployment recovery time | Deploy lỗi thì bao lâu khôi phục? | 30 phút |

> **Trả lời bằng tiếng Anh:** I would use the four DORA metrics. Two are about speed: how often we deploy and how long a change takes to reach production. Two are about stability: how many deployments fail and how fast we recover. I look at them together, because it is easy to be fast and unsafe. For example, 2 failed deployments out of 20 is a 10% failure rate.

**Đào sâu:** *"Your team does not measure this yet. What would you do first?"* Nói thật là chưa đo. Bắt đầu bằng dữ liệu đã có: lịch sử pipeline và ticket rollback. Lấy số hiện tại làm mốc rồi mới đặt mục tiêu. Đừng dùng số này để so sánh cá nhân, vì người ta sẽ làm đẹp số.

### 10. Do you use AI at work? How do you control the risk?

**Kiểm tra gì:** bạn cởi mở với cái mới, nhưng vẫn cẩn thận.

**Ý chính:** AI gợi ý, **người kiểm tra và chịu trách nhiệm**. Không đưa bí mật vào. Không để AI tự sửa production.

> **Trả lời bằng tiếng Anh:** Yes, I use it to write drafts, explain errors and review documents. But AI can be wrong and still sound sure. So I read the code, test it, and use the normal review process. I never paste secrets or customer data, and I only use tools that the company allows. I am still responsible for the result. For example, [a time AI was wrong and you found it].

**Ví dụ điền mẫu (giả định):**

> For example, I asked AI for a script to delete old log files. It used `find /var/log/app -mtime +7 -delete`. This also deletes files that are not logs. I ran it with `-print` first, saw a config file in the list, and added `-name "*.log"`. So I always do a dry run before I delete anything.

Dry run là chạy thử, chỉ in ra chứ chưa làm thật. Chuyện của bạn nên có đủ 3 ý: AI sai ở đâu, bạn phát hiện bằng cách nào, bây giờ bạn làm khác đi thế nào.

**Đào sâu:** *"Would you let an AI agent change production?"* Bắt đầu với quyền chỉ đọc. Sau đó cho nó đề xuất, người duyệt. Chỉ tự động với việc nhỏ, dễ quay lại và có log.

## 4. Khi bị hỏi "why?" liên tục

Mỗi lần "why?" là đi xuống một lớp. Ví dụ với câu 3:

```
A good release is small.          Why?
-> Easier to find the problem.    Why does that matter?
-> We recover faster.             Why not just test more?
-> Tests do not catch everything. Real traffic is different.
-> So we also need a fast rollback and a gradual rollout.
```

- **Bí thì nói ra:** "I am not sure, but my guess is... I would check it by...".
- **Được gợi ý thì nhận:** "Good point. A health check is not enough. I would also compare the error rate."
- **Chưa làm thật thì nói thật:** "I have not done this in production. I understand the idea, and I would start with...".
- **Không chắc đề bài thì hỏi lại:** "Do you mean one service, or the whole platform?"

## 5. Lỗi hay gặp

| Lỗi | Sửa thế nào |
| --- | --- |
| Bắt đầu bằng tên tool | Câu đầu tiên luôn nói về vấn đề |
| Nói toàn điều hay | Thêm một đánh đổi: "The downside is..." |
| Nói chung chung | Thêm một ví dụ thật và một con số |
| Dùng "we" cho mọi thứ | Nói rõ phần của mình: "My part was..." |
| Chê team cũ hoặc quy trình cũ | Nói điều muốn cải thiện, không nói xấu |
| Học thuộc từng chữ | Chỉ nhớ 5 bước và ví dụ của mình |

## 6. Tự kiểm tra

Đóng trang này lại. Mỗi câu nói 60 giây và ghi âm:

1. Câu 1, 3 và 6, mỗi câu có một ví dụ thật.
2. Một việc bạn từng tự động hóa, theo đủ 5 bước.
3. Một việc bạn **không** nên tự động hóa, và lý do.

Nghe lại và đếm: có nói vấn đề trước không, có đánh đổi không, có con số không.

## 7. Đọc thêm

- [DevOps tổng quan](devops-general.html): CALMS, DORA và các chiến lược deploy.
- [SRE in Practice](sre-practice.html): SLO, error budget, toil, postmortem.
- [Scenario Playbook](scenario-playbook.html): câu hỏi tình huống về automation, monitoring và migration.
- [Google SRE Book: Eliminating Toil](https://sre.google/sre-book/eliminating-toil/)
- [Google SRE Book: Postmortem Culture](https://sre.google/sre-book/postmortem-culture/)
- [DORA: các chỉ số đo việc giao phần mềm](https://dora.dev/guides/dora-metrics/)
